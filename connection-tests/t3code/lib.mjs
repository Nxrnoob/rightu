import { appendFileSync, mkdirSync } from "node:fs";
import { connect, uid } from "./t3client.mjs";
export { uid };
export const PROJECT = "f3dc1603-0b66-4656-be9e-ed683be571ec";
export const MODELS = { claude: { instanceId: "claudeAgent", model: "claude-haiku-4-5" }, codex: { instanceId: "codex", model: "gpt-5.6-luna" } };
const RAW = new URL("../raw/", import.meta.url); mkdirSync(RAW, { recursive: true });
export async function session(name) {
  const c = await connect({ raw: new URL(`${name}.ndjson`, RAW).pathname });
  const t0 = performance.now(); const now = () => Math.round(performance.now() - t0);
  const log = (...a) => { const l = `[${String(now()).padStart(6)}ms] ` + a.join(" "); console.log(l); };
  const seen = []; const waiters = [];
  const emit = (e) => { e.t = now(); seen.push(e); for (const w of [...waiters]) if (w.f(e)) { waiters.splice(waiters.indexOf(w), 1); w.res(e); } };
  // wait for a matching event with t >= since (looks at history too)
  const until = (f, ms = 60000, since = 0) => { const g = (e) => e.t >= since && f(e); const h = seen.find(g); if (h) return Promise.resolve(h);
    return new Promise((res, rej) => { const w = { f: g, res }; waiters.push(w); setTimeout(() => rej(new Error("timeout waiting: " + f)), ms); }); };
  const short = (s, n = 90) => JSON.stringify(String(s ?? "").slice(0, n));
  const onItem = (it) => {
    if (it.kind !== "event") { log(it.kind, it.snapshotSequence ?? it.sequence ?? "", it.kind === "text-delta" ? `${it.target} +${it.chunk.length} ${short(it.chunk)}` : ""); emit({ kind: it.kind, item: it }); return; }
    const { type, payload: p, runId } = it.event; let d = "";
    if (type.startsWith("run.")) d = `${p.id?.slice(-8)} status=${p.status}`;
    else if (type === "turn-item.updated") d = `${p.type} ${p.status} ` + ({ assistant_message: `streaming=${p.streaming} len=${p.text?.length} ${short(p.text)}`, reasoning: `len=${p.text?.length}`, command_execution: `${short(p.input)} exit=${p.exitCode} out=${short(p.output, 40)}`, file_change: `${p.fileName} +${p.additions} -${p.deletions} op=${p.operation}`, approval_request: `kind=${p.requestKind} ${short(p.prompt)} options=${(p.options ?? []).map((o) => o.decision)}`, user_message: `intent=${p.inputIntent} ${short(p.text, 50)}`, user_input_request: JSON.stringify(p.questions), error: JSON.stringify(p.failure ?? p.message), dynamic_tool: p.toolName ?? "", checkpoint: JSON.stringify(p.files?.map((f) => [f.path, f.kind])), run_interrupt_result: p.message, run_interrupt_request: p.message }[p.type] ?? "");
    else if (type === "runtime-request.updated") d = `${p.kind} ${p.status} cap=${p.responseCapability?.type} decision=${p.decision}`;
    else if (type === "message.updated") d = `${p.role} streaming=${p.streaming} len=${p.text?.length}`;
    else if (type === "provider-turn.updated" || type === "provider-session.updated") d = p.status;
    else if (type === "node.updated") d = `${p.kind} ${p.status}`;
    log(type, d); emit({ kind: "event", type, p, runId, seq: it.sequence });
  };
  const subscribe = async (threadId, afterSequence) => { const done = c.call("orchestration.subscribeThread", { threadId, ...(afterSequence === undefined ? {} : { afterSequence }), requestCompletionMarker: true, acceptTextDeltas: true }, (v) => v.forEach(onItem)); done.catch((e) => log("SUBSCRIBE ENDED", e.message)); await until((e) => e.kind === "synchronized", 15000); };
  const createThread = async (model, runtimeMode, title) => { const threadId = uid(); await c.dispatch({ type: "thread.create", createdBy: "user", creationSource: "web", threadId, projectId: PROJECT, title, modelSelection: model, runtimeMode, interactionMode: "default", branch: null, worktreePath: null }); return threadId; };
  const sendMsg = async (threadId, text, dispatchMode = { type: "start_immediately" }, extra = {}) => { const at = now(); const r = await c.dispatch({ type: "message.dispatch", createdBy: "user", creationSource: "web", threadId, messageId: uid(), text, attachments: [], dispatchMode, ...extra }); log(`SENT ${dispatchMode.type} (ack ${now() - at}ms seq ${r.sequence})`, short(text)); return at; };
  const respond = async (threadId, requestId, body) => { const at = now(); await c.dispatch({ type: "runtime-request.respond", threadId, requestId, ...body }); log("RESPONDED", JSON.stringify(body)); return at; };
  const interrupt = async (threadId, runId) => { const at = now(); await c.dispatch({ type: "run.interrupt", threadId, runId, reason: "voice cancel" }); log("INTERRUPT ACK", now() - at); return at; };
  // Runs re-emit their final status after a checkpoint, so always match on the run id, never "next run.updated".
  const newRun = async (since) => (await until((e) => e.type === "run.created", 15000, since)).p.id;
  const runIs = (runId, statuses, ms = 90000) => until((e) => e.type === "run.updated" && e.p.id === runId && statuses.includes(e.p.status), ms);
  const runEnd = (runId, ms = 90000) => runIs(runId, ["completed", "failed", "interrupted", "cancelled"], ms);
  const firstText = (runId, ms = 90000, since = 0) => until((e) => e.type === "turn-item.updated" && e.p.type === "assistant_message" && e.runId === runId && e.p.text, ms, since);
  const report = (o) => log("RESULT", JSON.stringify(o));
  const timing = async (at, runId) => { const first = seen.find((e) => e.t >= at && (e.runId === runId || e.p?.id === runId)); const running = await runIs(runId, ["running"]); const text = seen.find((e) => e.type === "turn-item.updated" && e.p.type === "assistant_message" && e.runId === runId && e.p.text); const end = await runEnd(runId); return { firstEventMs: first?.t - at, runningMs: running.t - at, firstTextMs: text ? text.t - at : null, endMs: end.t - at, status: end.p.status }; };
  const pendingReq = (since = 0, ms = 60000) => until((e) => e.type === "runtime-request.updated" && e.p.status === "pending", ms, since);
  return { c, log, now, seen, until, subscribe, createThread, sendMsg, respond, interrupt, runEnd, runIs, newRun, firstText, timing, report, pendingReq };
}
