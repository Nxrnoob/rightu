// Minimal dependency-free T3 Code 0.1.17 client (Node 22+/Bun). Effect RPC, JSON frames.
import { readFileSync, appendFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
export const BASE = "http://127.0.0.1:48790"; // isolated test server only
const TOKEN_FILE = new URL("../token", import.meta.url);
export const uid = () => randomUUID();
export async function ticket() {
  const token = readFileSync(TOKEN_FILE, "utf8").trim().split("\n")[0].trim();
  const r = await fetch(`${BASE}/api/auth/websocket-ticket/rpc`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
  const body = await r.json();
  if (!r.ok) throw new Error(`ticket HTTP ${r.status} ${JSON.stringify(body)}`);
  return body;
}
export async function connect({ query = { orchestrationProtocol: "2" }, raw } = {}) {
  const t0 = performance.now();
  const t = await ticket();
  const u = new URL(BASE.replace("http", "ws") + "/ws");
  for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
  u.searchParams.set("wsTicket", t.ticket);
  const ws = new WebSocket(u);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("websocket refused")); });
  const connectMs = Math.round(performance.now() - t0);
  let next = 0; const pending = new Map();
  const send = (m) => ws.send(JSON.stringify(m));
  ws.onmessage = (ev) => {
    if (raw) appendFileSync(raw, ev.data + "\n");
    const parsed = JSON.parse(ev.data);
    for (const m of Array.isArray(parsed) ? parsed : [parsed]) {
      if (m._tag === "Chunk") { pending.get(m.requestId)?.onChunk?.(m.values); send({ _tag: "Ack", requestId: m.requestId }); }
      else if (m._tag === "Exit") {
        const p = pending.get(m.requestId); pending.delete(m.requestId);
        if (m.exit._tag === "Success") p?.res(m.exit.value); else p?.rej(new Error(JSON.stringify(m.exit.cause).slice(0, 800)));
      } else if (m._tag === "Defect" || m._tag === "ClientProtocolError") { for (const p of pending.values()) p.rej(new Error(JSON.stringify(m).slice(0, 800))); }
    }
  };
  ws.onclose = (e) => { for (const p of pending.values()) p.rej(new Error(`closed ${e.code}`)); };
  const ping = setInterval(() => ws.readyState === 1 && send({ _tag: "Ping" }), 10000);
  const call = (tag, payload, onChunk) => new Promise((res, rej) => {
    const id = String(++next); pending.set(id, { res, rej, onChunk });
    send({ _tag: "Request", id, tag, payload, headers: [] });
  });
  return { call, connectMs, ticketExpiresAt: t.expiresAt,
    dispatch: (cmd) => call("orchestration.dispatchCommand", { commandId: uid(), ...cmd }),
    close: () => { clearInterval(ping); ws.close(); } };
}
