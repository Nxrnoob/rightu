// Models, efforts and empty threads against a SEPARATE copy of a coding app. Never point this at one you work in.
//   OC_URL=... OC_PASSWORD_FILE=... node test/live/models.ts opencode
//   T3_URL=... T3_TOKEN_FILE=... node test/live/models.ts t3code
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OpenCodeConnector } from "../../src/connectors/opencode.ts";
import { T3CodeConnector } from "../../src/connectors/t3code.ts";
import type { Connector, Thread } from "../../src/core/types.ts";

const which = process.argv[2];
const secret = (name: string) => readFileSync(process.env[name] ?? "", "utf8").trim();
const url = (which === "opencode" ? process.env.OC_URL : process.env.T3_URL) ?? "";
assert.ok(url && !["3773", "49374"].includes(new URL(url).port), "Use a separate copy of the app.");
const app: Connector = which === "opencode" ? new OpenCodeConnector({ url, password: secret("OC_PASSWORD_FILE") }) : new T3CodeConnector({ access: async () => ({ url, token: secret("T3_TOKEN_FILE") }), permissions: "approval-required", model: { instanceId: "claudeAgent", model: "claude-haiku-4-5" } });
const cheap = which === "opencode" ? { model: "opencode/deepseek-v4.1-flash-free", effort: "low" } : { model: "claudeAgent/claude-haiku-4-5" };
const threads = new Map<string, Thread>();
app.on("thread", (thread) => threads.set(thread.id, thread));
app.on("gone", (key) => threads.delete(key.split(":")[1]!));
const until = async (id: string, what: string, test: (thread: Thread) => boolean) => {
  for (let i = 0; i < 250; i++) {
    const thread = threads.get(id);
    if (thread && test(thread)) return thread;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${what}: still ${JSON.stringify({ status: threads.get(id)?.status, error: threads.get(id)?.lastError })}`);
};
const done = (thread: Thread) => ["finished", "failed", "stopped"].includes(thread.status);
/** Both halves can run at the same time: "models" or "controls". */
const part = process.argv[3];
let half = "models";
const step = async (name: string, run: () => Promise<unknown>) => {
  if (part && part !== half) return;
  try {
    console.log(`ok    ${name}: ${JSON.stringify(await run()) ?? ""}`);
  } catch (error) {
    process.exitCode = 1;
    console.log(`WRONG ${name}: ${(error as Error).message.slice(0, 300)}`);
  }
};

await app.connect();
const project = app.projects()[0]!;
let empty = "";
await step("lists models with efforts", async () => {
  const { list, now } = await app.models!(null, project.id);
  assert.ok(list.length && list.some((model) => model.efforts.length > 1));
  return { models: list.length, now };
});
await step("a new thread without a model gets one that runs", async () => {
  if (which !== "opencode") return "only for OpenCode";
  const thread = await until(await app.start({ projectId: project.id, title: "Default", text: "Reply with only: ok" }), "default model", done);
  assert.equal(thread.status, "finished", thread.lastError ?? "");
  return (await app.models!(thread.id, project.id)).now;
});
await step("opens an empty thread", async () => {
  empty = await app.start({ projectId: project.id, title: "New thread", text: null, use: cheap });
  const thread = await until(empty, "empty thread", () => true);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.deepEqual(await app.messages(empty, 5), []);
  return thread.status;
});
await step("the empty thread takes a message", async () => {
  await app.send(empty, "Reply with only: ok");
  const thread = await until(empty, "first message", done);
  assert.equal(thread.status, "finished", thread.lastError ?? "");
  return { now: (await app.models!(empty, project.id)).now, reply: await app.lastReply(empty) };
});
await step("changes the effort or model", async () => {
  const { list } = await app.models!(empty, project.id);
  const use = which === "opencode" ? { model: cheap.model, effort: "high" } : { model: "claudeAgent/claude-haiku-5-5", effort: list.find((model) => model.id === "claudeAgent/claude-haiku-5-5")?.efforts[0] };
  await app.useModel!(empty, { model: use.model, ...(use.effort && { effort: use.effort }) });
  await new Promise((resolve) => setTimeout(resolve, 500));
  const { now } = await app.models!(empty, project.id);
  assert.equal(now?.model, use.model);
  assert.equal(now?.effort, use.effort);
  await app.send(empty, "Reply with only: fine");
  await until(empty, "started", (thread) => thread.status === "running").catch(() => {});
  const thread = await until(empty, "after the change", done);
  assert.equal(thread.status, "finished", thread.lastError ?? "");
  return now;
});
if (which === "opencode") {
  await step("repairs a variant the model does not have", async () => {
    await app.useModel!(empty, { model: cheap.model, effort: "xhigh" });
    await app.send(empty, "Reply with only: ok");
    await until(empty, "started", (thread) => thread.status === "running").catch(() => {});
    const thread = await until(empty, "bad variant", done);
    assert.equal(thread.status, "finished", thread.lastError ?? "");
    return (await app.models!(empty, project.id)).now;
  });
}
await step("starts in a folder it does not know", async () => {
  const path = join(tmpdir(), `rightu-folder-${process.pid}`);
  mkdirSync(path);
  const projectId = app.anyFolder ? path : (await app.addProject!("rightu folder", path)).id;
  const id = await app.start({ projectId, title: "Elsewhere", text: null, use: cheap });
  return (await until(id, "folder", () => true)).projectName;
});
half = "controls";
if (part === half) empty = await app.start({ projectId: project.id, title: "New thread", text: null, use: cheap });
await step("a message waits for the current work, and can be taken back", async () => {
  await app.send(empty, "Count slowly from 1 to 60, one number per line, with a short remark on each.");
  await until(empty, "started", (thread) => thread.status === "running");
  await app.send(empty, "Reply with only: LATER");
  await new Promise((resolve) => setTimeout(resolve, 700));
  const took = await app.forgetLast!(empty);
  await app.stop(empty);
  await until(empty, "stopped", done);
  await new Promise((resolve) => setTimeout(resolve, 2500));
  assert.equal(took, true);
  assert.doesNotMatch((await app.lastReply(empty)) ?? "", /^LATER/);
  return threads.get(empty)!.status;
});
await step("stop also holds what was waiting, and the next message still runs", async () => {
  await app.send(empty, "Count slowly from 1 to 60, one number per line, with a short remark on each.");
  await until(empty, "started", (thread) => thread.status === "running");
  await app.send(empty, "Reply with only: LATER");
  await new Promise((resolve) => setTimeout(resolve, 700));
  await app.stop(empty);
  await new Promise((resolve) => setTimeout(resolve, 4000));
  assert.notEqual(threads.get(empty)!.status, "running", "the waiting message ran");
  await app.send(empty, "Reply with only: NEXT");
  let reply: string | null = null;
  for (let i = 0; i < 40 && !/NEXT/.test(reply ?? ""); i++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    reply = await app.lastReply(empty);
  }
  assert.match(reply ?? "", /NEXT/);
  return reply;
});
await step("rename", async () => {
  await app.rename!(empty, "Payments fix");
  return (await until(empty, "new name", (thread) => thread.title === "Payments fix")).title;
});
await step("plan mode on and off", async () => {
  await app.planMode!(empty, true);
  await app.planMode!(empty, false);
});
await step("what changed", async () => app.changes!(empty));
await step("archive and bring back", async () => {
  await app.archive!(empty, true);
  for (let i = 0; i < 50 && threads.has(empty); i++) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(!threads.has(empty), "still listed");
  await app.archive!(empty, false);
  return (await until(empty, "back", () => true)).title;
});
app.close();
setTimeout(() => process.exit(), 200);
