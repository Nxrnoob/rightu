import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Thread } from "../src/core/types.ts";
import { loadConfig, saveConfig } from "../src/main/config.ts";
import { Practice } from "../src/main/practice.ts";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("the practice thread asks once, and ends after a yes, a no or anything else", async () => {
  for (const [act, reply] of [
    [(one: Practice) => one.approve("practice", "practice", true), /12 tests pass/],
    [(one: Practice) => one.approve("practice", "practice", false), /did not run/],
    [(one: Practice) => one.send(), /ready/],
  ] as const) {
    let done = 0;
    const seen: Thread[] = [];
    const practice = new Practice(() => done++);
    practice.on("thread", (thread) => seen.push(thread));
    await practice.connect();
    await sleep(800);
    assert.equal(seen.at(-1)?.pending?.kind, "approval");
    await act(practice);
    await sleep(2100);
    assert.deepEqual([seen.map(({ status }) => status), done], [["running", "waiting", "running", "finished"], 1]);
    assert.match(seen.at(-1)!.lastReply!, reply);
  }
});

test("an answer that comes after the user went on does nothing", async () => {
  let done = 0;
  const practice = new Practice(() => done++);
  await practice.connect();
  practice.close();
  await practice.approve("practice", "practice", true);
  await sleep(2100);
  assert.equal(done, 0);
});

test("the introduction comes on the very first start, and not for those who had Rightu before", () => {
  const dir = mkdtempSync(join(tmpdir(), "rightu-config-"));
  try {
    assert.equal(loadConfig(dir).welcome, true);
    assert.equal(loadConfig(dir).welcome, true, "it was not finished yet");
    saveConfig(dir, { ...loadConfig(dir), welcome: false });
    assert.equal(loadConfig(dir).welcome, false);
    const old = JSON.parse(readFileSync(join(dir, "config.json"), "utf8")) as Record<string, unknown>;
    delete old.welcome;
    writeFileSync(join(dir, "config.json"), JSON.stringify(old));
    assert.equal(loadConfig(dir).welcome, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
