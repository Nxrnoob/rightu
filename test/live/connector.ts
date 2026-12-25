// Drives a SEPARATE copy of a coding app through its connector. Never point this at one you work in.
//   T3_URL=http://127.0.0.1:48790 T3_TOKEN_FILE=/path/token node test/live/connector.ts t3code
//   OC_URL=http://127.0.0.1:47611 OC_PASSWORD_FILE=/path/password OC_MODEL=big-pickle node test/live/connector.ts opencode
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { OpenCodeConnector } from "../../src/connectors/opencode.ts";
import { T3CodeConnector } from "../../src/connectors/t3code.ts";
import type { Connector, Thread } from "../../src/core/types.ts";

const which = process.argv[2];
const secret = (name: string) => readFileSync(process.env[name] ?? "", "utf8").trim();

function open(): Connector {
  if (which === "opencode") {
    const url = process.env.OC_URL ?? "http://127.0.0.1:47611";
    return new OpenCodeConnector({ url, password: secret("OC_PASSWORD_FILE"), model: { providerID: "opencode", id: process.env.OC_MODEL ?? "big-pickle" } });
  }
  const url = process.env.T3_URL ?? "http://127.0.0.1:48790";
  assert.notEqual(new URL(url).port, "3773", "3773 is the port people work on. Use a separate copy.");
  const token = secret("T3_TOKEN_FILE");
  return new T3CodeConnector({ access: async () => ({ url, token }), model: { instanceId: "claudeAgent", model: "claude-haiku-4-5" }, permissions: "approval-required" });
}

const app = open();
const t0 = performance.now();
const at = () => `${((performance.now() - t0) / 1000).toFixed(1)}s`.padStart(6);
const threads = new Map<string, Thread>();
const history = new Map<string, string[]>();
const progress = new Map<string, string[]>();
app.on("connection", (up, detail) => console.log(at(), "connection", up, detail ?? ""));
app.on("progress", (key, text) => progress.set(key, [...(progress.get(key) ?? []), text]));
app.on("thread", (thread) => {
  threads.set(thread.id, thread);
  history.set(thread.id, [...(history.get(thread.id) ?? []), thread.status]);
});

async function until(id: string, test: (thread: Thread) => boolean, what: string): Promise<Thread> {
  for (let i = 0; i < 450; i++) {
    const thread = threads.get(id);
    if (thread && test(thread)) return thread;
    if (thread && /request|question/.test(what) && thread.status === "finished") break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`timed out: ${what} (now ${threads.get(id)?.status})`);
}

await app.connect();
const project = app.projects()[0];
assert.ok(project, "the test copy needs one project");
console.log(at(), "project", project.name, "threads", threads.size);
const launch = (title: string, text: string) => app.start({ projectId: project.id, title, text });

const only = process.argv.slice(3);
const checks: Record<string, () => Promise<string>> = {
  async approval() {
    const id = await launch("Approval", "Run this shell command: touch approved.txt && echo rightu-ok. Then say one short sentence with what it printed.");
    const asked = await until(id, (thread) => thread.pending?.kind === "approval", "approval request");
    assert.ok(asked.pending?.kind === "approval" && asked.pending.detail.includes("rightu-ok"));
    await app.approve(id, asked.pending.id, true);
    const done = await until(id, (thread) => thread.status === "finished", "finish");
    assert.match(done.lastReply ?? "", /rightu-ok/);
    await assert.rejects(app.approve(id, asked.pending.id, true), /no longer waiting/);
    await app.send(id, "Reply with only the word: pineapple");
    await until(id, (thread) => /pineapple/i.test(thread.lastReply ?? ""), "follow-up");
    return `"${asked.pending.detail}" -> ${done.lastReply}`;
  },
  async denial() {
    const id = await launch("Denial", "Run this shell command: touch should-not-exist.txt. If it is refused, do not retry. Say in one short sentence what happened.");
    const asked = await until(id, (thread) => thread.pending?.kind === "approval", "approval request");
    await app.approve(id, asked.pending!.id, false);
    const done = await until(id, (thread) => ["finished", "stopped"].includes(thread.status), "finish");
    return `${done.status}: ${done.lastReply}`;
  },
  async question() {
    const id = await launch("Question", "Use your question tool to ask me one single-choice question: 'Which colour?' with options Red, Green, Blue. Then reply with only the colour I picked.");
    const asked = await until(id, (thread) => thread.pending?.kind === "question", "question");
    assert.ok(asked.pending?.kind === "question");
    const question = asked.pending.questions[0]!;
    assert.deepEqual(question.options.map((option) => option.label), ["Red", "Green", "Blue"]);
    await app.answer(id, asked.pending.id, { [question.id]: ["Green"] });
    const done = await until(id, (thread) => thread.status === "finished", "finish");
    assert.match(done.lastReply ?? "", /green/i);
    return `${question.text} -> ${done.lastReply}`;
  },
  async redirectAndStop() {
    const story = "Without tools, write a 900 word story about a lighthouse, in many short paragraphs.";
    const id = await launch("Redirect", story);
    await until(id, (thread) => thread.status === "running", "run");
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const from = performance.now();
    await app.redirect(id, "Change of plan. Reply with only the word: mango");
    await until(id, (thread) => /mango/i.test(thread.lastReply ?? "") && thread.status === "finished", "redirect");
    const redirected = Math.round(performance.now() - from);
    await app.send(id, story);
    await until(id, (thread) => thread.status === "running", "second run");
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const stopping = performance.now();
    await app.stop(id);
    await until(id, (thread) => thread.status === "stopped", "stop");
    return `redirect ${redirected} ms, stop ${Math.round(performance.now() - stopping)} ms`;
  },
};

const results = await Promise.allSettled(Object.entries(checks).filter(([name]) => !only.length || only.includes(name)).map(async ([name, run]) => {
  const result = await run();
  console.log(at(), "PASS", name, "-", result);
}));
results.forEach((result, i) => result.status === "rejected" && console.log(at(), "FAIL", Object.keys(checks)[i], result.reason.message));
for (const [id, steps] of history) if (steps.length > 1) console.log("      ", threads.get(id)?.title.padEnd(10), steps.join(" > "), `| progress ${progress.get(`${which}:${id}`)?.length ?? 0}`);
app.close();
process.exit(results.some((result) => result.status === "rejected") ? 1 : 0);
