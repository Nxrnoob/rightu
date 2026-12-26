// Plays the recordings from `npm run record` to the real ears and checks what is understood.
//   node test/live/recordings.ts [folder]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Director, HOME } from "../../src/core/director.ts";
import { Hearing } from "../../src/core/hearing.ts";
import type { Thread } from "../../src/core/types.ts";
import { withoutName } from "../../src/core/words.ts";
import { api } from "../sim/engine.ts";

const folder = process.argv[2] ?? "recordings";
const key = process.env.SARVAM_API_KEY ?? process.env.sarvam_key ?? "";
type Want = { ignore?: boolean; kind?: string; allow?: string; task?: boolean; model?: boolean; orders?: boolean };
const groups = JSON.parse(readFileSync("tools/record/scenarios.json", "utf8")) as { items: { id: string; like: string; want: Want }[] }[];
const items = groups.flatMap((group) => group.items);
const have = existsSync(folder) ? readdirSync(folder) : [];
const todo = items.filter((item) => have.includes(`${item.id}.wav`));
const thread = (id: string, title: string, projectName: string, status: Thread["status"] = "finished"): Thread => ({ key: id, agent: "t3code", id, title, projectId: projectName, projectName, status, pending: null, lastReply: null, lastError: null, updatedAt: 1 });
const threads = [thread("a", "Fix login redirect", "shop", "running"), thread("b", "Payment webhook retries", "shop"), thread("c", "Move blog to Astro", "blog")];
const projects = [{ id: homedir(), name: HOME, path: homedir() }, { id: "shop", name: "shop", path: "/p/shop" }, { id: "blog", name: "blog", path: "/p/blog" }];
const card = { thread: { ...threads[0]!, status: "waiting" as const }, pending: { kind: "approval" as const, id: "1", title: "Run a command", detail: "npm test" } };
const director = new Director(api);
let right = 0;
const lines: string[] = [];
await Promise.all([0, 1, 2].map(async (lane) => {
  const hearing = new Hearing(key);
  hearing.setTerms(["Rightu", "T3 Code", "OpenCode", "package.json", "npm test", "DeepSeek"]);
  await hearing.warm();
  for (let i = lane; i < todo.length; i += 3) {
    const { id, want } = todo[i]!;
    const pcm = readFileSync(join(folder, `${id}.wav`)).subarray(44);
    const words = hearing.begin();
    for (let at = 0; at < pcm.length; at += 3200) {
      hearing.audio(pcm.subarray(at, at + 3200));
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    hearing.end();
    const { text } = await words;
    if (!text) {
      if (want.ignore) right++;
      lines[i] = `${want.ignore ? "ok   " : "WRONG"} ${id}: heard nothing`;
      continue;
    }
    const d = await director.understand({ text: withoutName(text), focus: threads[0]!, asked: want.allow ? card : null, threads, projects, agents: [{ agent: "t3code", label: "T3 Code" }, { agent: "opencode", label: "OpenCode" }], lastSpoken: null, openMic: { sinceSpoken: 10 } });
    const wrong = want.ignore ? d.addressed >= 0.7 && "taken as meant for Rightu" : [want.kind && d.kind !== want.kind && `kind ${d.kind}`, want.allow && d.allow !== want.allow && `allow ${d.allow}`, want.task !== undefined && d.task !== want.task && `task ${d.task}`, want.model !== undefined && d.model !== want.model && `model ${d.model}`, want.orders && !d.orders && "one order", d.addressed < 0.4 && "not meant for Rightu"].filter(Boolean).join(", ");
    if (!wrong) right++;
    lines[i] = `${wrong ? "WRONG" : "ok   "} ${id}: ${text}${wrong ? `\n      -> ${wrong}` : ""}`;
  }
  hearing.close();
}));
console.log(`${lines.join("\n")}\n${right} of ${todo.length} right`);
process.exit(0);
