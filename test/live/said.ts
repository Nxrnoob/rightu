// Sentences people really said, through all of Rightu, on SEPARATE copies of both apps.
//   OC_URL=... OC_PASSWORD_FILE=... T3_URL=... T3_TOKEN_FILE=... node test/live/said.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { OpenCodeConnector } from "../../src/connectors/opencode.ts";
import { T3CodeConnector } from "../../src/connectors/t3code.ts";
import { brief, Session } from "../sim/engine.ts";

const secret = (name: string) => readFileSync(process.env[name] ?? "", "utf8").trim();
const [oc, t3] = [process.env.OC_URL ?? "", process.env.T3_URL ?? ""];
for (const url of [oc, t3]) assert.ok(url && !["3773", "49374"].includes(new URL(url).port), "Use separate copies.");
const apps = [new T3CodeConnector({ access: async () => ({ url: t3, token: secret("T3_TOKEN_FILE") }), permissions: "approval-required", model: { instanceId: "claudeAgent", model: "claude-haiku-4-5" } }), new OpenCodeConnector({ url: oc, password: secret("OC_PASSWORD_FILE") })];
const session = new Session(apps);
await Promise.all(apps.map((app) => app.connect()));
for (const text of [
  "Rightu, open a new thread in T3 Code, but not in the shop folder. Just open it in the uh home folder of this laptop.",
  "Ask it to say hello and nothing else.",
  "Alright, in the OpenCode, can you start a new thread and ask it to say the current free storage in this laptop?",
  "Then can you change the uh variant to just low?",
  "Which model is it using now?",
  "Rename this thread to storage check.",
  "Open a new thread in OpenCode with DeepSeek flash free on max and ask it what two plus two is.",
  "Archive this thread.",
  "Undo that.",
]) {
  const { did, said } = await session.say(text, 15_000);
  if (text.startsWith("Ask it to say hello")) assert.ok(did.some((entry) => entry.what === "told the thread" && entry.thread === "New thread"), "not the thread that was just opened");
  // The sentence that went wrong twice: the folder that was ruled out must not be used.
  if (text.includes("not in the shop")) assert.ok(did.some((entry) => entry.what === "opened" && !/shop/.test(String(entry.project))), "opened in the wrong folder");
  console.log(`\nSAYS   ${text}`);
  for (const entry of did) if (!["said", "timing"].includes(entry.what)) console.log(`       ${brief(entry).slice(0, 230)}`);
  for (const line of said) console.log(`RIGHTU ${line}`);
}
process.exit(0);
