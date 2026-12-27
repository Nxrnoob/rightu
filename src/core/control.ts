import net from "node:net";
import os from "node:os";
import { chmod, mkdir, unlink } from "node:fs/promises";
import path from "node:path";

/** The user's number, so two users on one computer do not share a socket. */
const socketUser = () => (typeof process.getuid === "function" ? String(process.getuid()) : "user");

export function controlPath(platform = process.platform, env: NodeJS.ProcessEnv = process.env): string {
  if (env.RIGHTU_SOCKET) return env.RIGHTU_SOCKET;
  if (platform === "win32") return `\\\\.\\pipe\\rightu-${env.USERNAME || env.USER || "user"}`;
  if (platform === "darwin") {
    // A fixed private folder, so an app from Finder and a terminal agree even when TMPDIR or XDG_RUNTIME_DIR differ.
    const socket = path.join(env.HOME || os.homedir(), "Library", "Application Support", "Rightu", "rightu.sock");
    // macOS limits a socket name to 103 bytes, so a very long home falls back to a short one.
    if (Buffer.byteLength(socket) <= 103) return socket;
    return path.join(os.tmpdir(), `rightu-${socketUser()}.sock`);
  }
  if (env.XDG_RUNTIME_DIR) return path.posix.join(env.XDG_RUNTIME_DIR, "rightu.sock");
  return path.join(os.tmpdir(), `rightu-${socketUser()}.sock`);
}

function probe(socketPath: string): Promise<boolean> {
  return new Promise(resolve => {
    const client = net.createConnection(socketPath);
    const done = (active: boolean): void => { client.destroy(); resolve(active); };
    client.once("connect", () => done(true));
    client.once("error", () => done(false));
    client.setTimeout(500, () => done(false));
  });
}

export async function serveControl(socketPath: string, handle: (command: string, rest: string) => Promise<string> | string): Promise<{ close(): Promise<void> }> {
  if (process.platform !== "win32") {
    await mkdir(path.dirname(socketPath), { recursive: true });
    if (await probe(socketPath)) throw new Error("Rightu is already running");
    try { await unlink(socketPath); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
  const server = net.createServer(socket => {
    let buffer = "";
    let finished = false;
    socket.setEncoding("utf8"); // keeps a Hindi letter whole when it is split across two chunks
    socket.on("error", () => {});
    const reply = (payload: { ok: boolean; text: string }): void => {
      if (finished) return;
      finished = true;
      socket.end(`${JSON.stringify(payload)}\n`);
    };
    socket.on("data", chunk => {
      if (finished) return;
      buffer += chunk;
      if (Buffer.byteLength(buffer) > 8192) { reply({ ok: false, text: "Command too long" }); return; }
      const newline = buffer.indexOf("\n");
      if (newline < 0) return;
      const line = buffer.slice(0, newline).replace(/\r$/, "");
      const match = /^(\S+)(?:\s+(.*))?$/.exec(line);
      if (!match) { reply({ ok: false, text: "Empty command" }); return; }
      Promise.resolve().then(() => handle(match[1]!, match[2] ?? "")).then(text => reply({ ok: true, text: String(text ?? "") }), error => reply({ ok: false, text: error instanceof Error ? error.message : String(error) }));
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) => reject(error.code === "EADDRINUSE" ? new Error("Rightu is already running") : error));
    server.listen(socketPath, () => { resolve(); });
  });
  if (process.platform !== "win32") await chmod(socketPath, 0o600);
  return { close: async () => {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    if (process.platform !== "win32") { try { await unlink(socketPath); } catch { /* already removed */ } }
  } };
}

export function sendControl(socketPath: string, line: string, timeoutMs = 2000): Promise<string> {
  return new Promise((resolve, reject) => {
    const client = net.createConnection(socketPath);
    client.setEncoding("utf8");
    let data = "";
    let settled = false;
    const finish = (error?: Error, text?: string): void => {
      if (settled) return;
      settled = true; client.destroy();
      if (error) reject(error); else resolve(text ?? "");
    };
    client.setTimeout(timeoutMs, () => finish(new Error("Control request timed out")));
    client.once("error", error => finish(error));
    client.once("connect", () => client.write(`${line.replace(/[\r\n]+/g, " ")}\n`));
    client.on("data", chunk => {
      data += chunk;
      if (Buffer.byteLength(data) > 8192) { finish(new Error("Invalid control response")); return; }
      if (!data.includes("\n")) return;
      try {
        const response = JSON.parse(data.slice(0, data.indexOf("\n"))) as { ok: boolean; text: string };
        if (response.ok) finish(undefined, response.text); else finish(new Error(response.text));
      } catch { finish(new Error("Invalid control response")); }
    });
  });
}
