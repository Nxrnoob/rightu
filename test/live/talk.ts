// Says each line to Rightu, connected to SEPARATE copies of T3 Code and OpenCode, and shows what it did.
//   LAB=/path/to/lab node test/live/talk.ts "first line" "second line"
import { readFileSync } from "node:fs";
import { OpenCodeConnector } from "../../src/connectors/opencode.ts";
import { T3CodeConnector } from "../../src/connectors/t3code.ts";
import { brief, Session } from "../sim/engine.ts";

const lab = process.env.LAB;
if (!lab) throw new Error("Set LAB to the folder of the separate copies");
const token = readFileSync(`${lab}/token`, "utf8").trim();
const t3 = new T3CodeConnector({ access: async () => ({ url: "http://127.0.0.1:48790", token }), model: { instanceId: "claudeAgent", model: "claude-haiku-4-5" }, permissions: "approval-required" });
const openCode = new OpenCodeConnector({
  access: async () => JSON.parse(readFileSync(`${lab}/ocsvc/state/opencode/service.json`, "utf8")) as { url: string; password: string },
  model: { providerID: "opencode", id: "big-pickle" },
});
const session = new Session(process.env.ONLY_T3 ? [t3] : [t3, openCode]);
await Promise.all([t3.connect(), ...(process.env.ONLY_T3 ? [] : [openCode.connect()])]);
await session.quiet(1500);
for (const line of process.argv.slice(2)) {
  const from = performance.now();
  console.log(`\nYOU  ${line}`);
  const heard = await session.say(line);
  if (heard.did.some((entry) => entry.what === "asked the thread")) heard.did.push(...(await session.next(40_000)).did);
  for (const entry of heard.did) console.log(`  ${brief(entry)}`);
  console.log(`  (${((performance.now() - from) / 1000).toFixed(1)} s)`);
}
process.exit(0);
