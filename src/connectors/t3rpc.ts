// The small part of T3 Code's WebSocket protocol that Rightu uses. Checked against 0.1.17.
import { randomUUID } from "node:crypto";

export class T3Error extends Error {}
export const T3_REFUSED = "T3 Code did not accept the access token";

interface Call {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  onValues?: (values: unknown[]) => void;
}

interface Frame {
  _tag: string;
  requestId?: string;
  values?: unknown[];
  exit?: { _tag: string; value?: unknown; cause?: unknown };
}

const PING_MS = 10_000;
const CALL_TIMEOUT_MS = 15_000;

export class T3Rpc {
  #ws: WebSocket;
  #calls = new Map<string, Call>();
  #next = 0;
  #ping: NodeJS.Timeout;
  #lastFrame = Date.now();
  closed: Promise<string>;

  private constructor(ws: WebSocket) {
    this.#ws = ws;
    this.closed = new Promise((resolve) => {
      ws.onclose = (event) => {
        clearInterval(this.#ping);
        const reason = event.reason || `closed (${event.code})`;
        for (const call of this.#calls.values()) call.reject(new T3Error(`T3 Code ${reason}`));
        this.#calls.clear();
        resolve(reason);
      };
    });
    ws.onmessage = (event) => {
      this.#lastFrame = Date.now();
      const data = JSON.parse(String(event.data)) as Frame | Frame[];
      for (const frame of Array.isArray(data) ? data : [data]) this.#receive(frame);
    };
    this.#ping = setInterval(() => {
      // A laptop that slept can leave a dead socket behind that never reports closing.
      if (Date.now() - this.#lastFrame > PING_MS * 3) return ws.close();
      this.#send({ _tag: "Ping" });
    }, PING_MS);
  }

  static async open(url: string, token: string): Promise<T3Rpc> {
    const response = await fetch(new URL("/api/auth/websocket-ticket/rpc", url), {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    }).catch(() => {
      throw new T3Error(`T3 Code is not running at ${url}`);
    });
    if (response.status === 401 || response.status === 403) throw new T3Error(T3_REFUSED);
    if (!response.ok) throw new T3Error(`T3 Code answered with HTTP ${response.status}`);
    const { ticket } = (await response.json()) as { ticket: string };
    const target = new URL("/ws", url.replace(/^http/, "ws"));
    target.searchParams.set("orchestrationProtocol", "2");
    target.searchParams.set("wsTicket", ticket);
    const ws = new WebSocket(target);
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new T3Error("T3 Code refused the connection"));
    });
    return new T3Rpc(ws);
  }

  /** One request, one answer. */
  call<T>(tag: string, payload: object): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new T3Error(`T3 Code did not answer ${tag}`)), CALL_TIMEOUT_MS);
      this.#request(tag, payload, {
        resolve: (value) => (clearTimeout(timer), resolve(value as T)),
        reject: (error) => (clearTimeout(timer), reject(error)),
      });
    });
  }

  /** A feed that stays open. Resolves or rejects only when the feed ends. */
  subscribe(tag: string, payload: object, onValues: (values: unknown[]) => void): Promise<unknown> {
    return new Promise((resolve, reject) => this.#request(tag, payload, { resolve, reject, onValues }));
  }

  command(command: { type: string; [key: string]: unknown }): Promise<{ sequence: number }> {
    return this.call("orchestration.dispatchCommand", { commandId: randomUUID(), ...command });
  }

  close(): void {
    this.#ws.close();
  }

  #request(tag: string, payload: object, call: Call): void {
    if (this.#ws.readyState !== WebSocket.OPEN) return call.reject(new T3Error("T3 Code is not connected"));
    const id = String(++this.#next);
    this.#calls.set(id, call);
    this.#send({ _tag: "Request", id, tag, payload, headers: [] });
  }

  #send(frame: object): void {
    if (this.#ws.readyState === WebSocket.OPEN) this.#ws.send(JSON.stringify(frame));
  }

  #receive(frame: Frame): void {
    if (frame._tag === "Defect" || frame._tag === "ClientProtocolError") {
      for (const call of this.#calls.values()) call.reject(new T3Error("T3 Code did not understand the request"));
      this.#calls.clear();
      return;
    }
    const id = frame.requestId;
    const call = id === undefined ? undefined : this.#calls.get(id);
    if (!call || id === undefined) return;
    if (frame._tag === "Chunk") {
      call.onValues?.(frame.values ?? []);
      this.#send({ _tag: "Ack", requestId: id });
    } else if (frame._tag === "Exit") {
      this.#calls.delete(id);
      if (frame.exit?._tag === "Success") call.resolve(frame.exit.value);
      else call.reject(new T3Error(`T3 Code said no: ${plainCause(frame.exit?.cause)}`));
    }
  }
}

function plainCause(cause: unknown): string {
  const message = JSON.stringify(cause ?? "").match(/"message":"((?:[^"\\]|\\.)*)"/)?.[1];
  return (message ?? "unknown reason").slice(0, 200);
}
