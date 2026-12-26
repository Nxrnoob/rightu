// With the microphone always open: is this meant for Rightu? Takes files of examples written by other models.
//   node test/live/meant.ts examples.json [more.json]
import { readFileSync } from "node:fs";
import { Director } from "../../src/core/director.ts";
import { api } from "../sim/engine.ts";
import type { Thread } from "../../src/core/types.ts";

interface Example { text: string; meant: boolean; recent: boolean; note?: string }
const examples = process.argv.slice(2).flatMap((file) => JSON.parse(readFileSync(file, "utf8")) as Example[]);
const director = new Director(api);
const thread = (id: string, title: string, projectName: string, status: Thread["status"]): Thread => ({ key: `t3code:${id}`, agent: "t3code", id, title, projectId: projectName, projectName, status, pending: null, lastReply: null, lastError: null, updatedAt: Date.now() });
const threads = [thread("1", "Fix login redirect", "shop-app", "running"), thread("2", "Payment webhook retries", "shop-app", "finished"), thread("3", "Server hardening", "vicious", "finished"), thread("4", "Docker build cache", "infra", "finished")];
const projects = ["shop-app", "vicious", "infra"].map((name) => ({ id: name, name, path: `/w/${name}` }));
const rows: (Example & { p: number; kind: string; complete: number })[] = [];
for (let i = 0; i < examples.length; i += 8) {
  rows.push(
    ...(await Promise.all(
      examples.slice(i, i + 8).map(async (example) => {
        const got = await director.understand({
          text: example.text, focus: threads[0]!, asked: null, threads, projects,
          agents: [{ agent: "t3code", label: "T3 Code" }, { agent: "opencode", label: "OpenCode" }],
          lastSpoken: example.recent ? "Login redirect fix हो गया है। Tests अभी run नहीं हुए, चला दूँ?" : null,
          openMic: { sinceSpoken: example.recent ? 8 : 1500 },
        });
        return { ...example, p: got.addressed, kind: got.kind, complete: got.complete };
      }),
    )),
  );
}
const HARMLESS = new Set(["talk", "status", "question", "more", "repeat"]);
for (const recent of [true, false]) {
  const some = rows.filter((row) => row.recent === recent);
  const meant = some.filter((row) => row.meant);
  const others = some.filter((row) => !row.meant);
  console.log(`\n${recent ? "just after talking" : "after a long silence"}: ${meant.length} meant for Rightu, ${others.length} not`);
  for (const limit of [0.4, 0.6, 0.7, 0.85]) {
    const heard = meant.filter((row) => row.p >= limit).length;
    const wrong = others.filter((row) => row.p >= limit);
    console.log(`  at ${limit}: hears ${Math.round((heard / meant.length) * 100)}% | reacts wrongly ${wrong.length}, of which would act ${wrong.filter((row) => !HARMLESS.has(row.kind)).length}`);
  }
}
console.log("\nmissed (below 0.5)");
for (const row of rows.filter((row) => row.meant && row.p < 0.5)) console.log(`  ${row.p.toFixed(2)} ${row.recent ? "recent" : "silent"} ${row.text}`);
console.log("\nnot meant, but 0.5 or more");
for (const row of rows.filter((row) => !row.meant && row.p >= 0.5)) console.log(`  ${row.p.toFixed(2)} ${row.recent ? "recent" : "silent"} ${row.kind.padEnd(9)} ${row.text}`);
const cut = rows.filter((row) => row.meant && row.complete < 0.35);
console.log(`\nwould wait for the rest of ${cut.length} of ${rows.filter((row) => row.meant).length}: ${cut.map((row) => row.text).slice(0, 6).join(" / ")}`);
process.exit(0);
