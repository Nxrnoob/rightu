// A page to record test sentences with your own voice.
//   npm run record
// The recordings stay in recordings/ on this computer. Git ignores that folder.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.RECORDINGS ?? join(here, "..", "..", "recordings");
const port = Number(process.env.PORT ?? 4780);
const scenarios = JSON.parse(readFileSync(join(here, "scenarios.json"), "utf8"));
const ids = new Set(scenarios.flatMap((group) => group.items.map((item) => item.id)));
const MOST = 20_000_000;
mkdirSync(out, { recursive: true, mode: 0o700 });

const send = (res, code, body, type = "application/json") => res.writeHead(code, { "content-type": type, "cache-control": "no-store" }).end(body);

createServer((req, res) => {
  // Only this page, on this computer.
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host ?? "")) return send(res, 403, "{}");
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
  if (req.method === "GET" && url.pathname === "/") return send(res, 200, readFileSync(join(here, "index.html")), "text/html; charset=utf-8");
  if (req.method === "GET" && url.pathname === "/list") {
    const saved = readdirSync(out).filter((name) => name.endsWith(".wav")).map((name) => name.slice(0, -4));
    return send(res, 200, JSON.stringify({ scenarios, saved, folder: out }));
  }
  const id = url.pathname.match(/^\/take\/([\w-]+)$/)?.[1];
  if (!id || !ids.has(id)) return send(res, 404, "{}");
  const file = join(out, `${id}.wav`);
  if (req.method === "GET") return existsSync(file) ? send(res, 200, readFileSync(file), "audio/wav") : send(res, 404, "{}");
  if (req.headers["x-rightu"] !== "record") return send(res, 403, "{}");
  if (req.method === "DELETE") return rmSync(file, { force: true }), send(res, 200, "{}");
  if (req.method !== "PUT") return send(res, 405, "{}");
  const parts = [];
  let size = 0;
  req.on("data", (part) => {
    size += part.length;
    if (size > MOST) return req.destroy();
    parts.push(part);
  });
  req.on("end", () => {
    const wav = Buffer.concat(parts);
    if (wav.subarray(0, 4).toString() !== "RIFF") return send(res, 400, "{}");
    try {
      mkdirSync(out, { recursive: true, mode: 0o700 });
      writeFileSync(file, wav, { mode: 0o600 });
      send(res, 200, "{}");
    } catch (error) {
      console.log(`Could not save ${id}: ${error.message}`);
      send(res, 500, "{}");
    }
  });
}).listen(port, "127.0.0.1", () => console.log(`Open http://127.0.0.1:${port}\nRecordings are saved in ${out}`));
