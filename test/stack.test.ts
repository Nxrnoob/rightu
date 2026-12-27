// Which sessions stand on screen, and in whose colour.
import assert from "node:assert/strict";
import test from "node:test";
import { originOf } from "../src/connectors/t3code.ts";
import { arrange, type Session } from "../src/widget/stack.ts";

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;
const session = (key: string, status: Session["status"], hoursAgo = 0): Session => ({ key, status, at: NOW - hoursAgo * HOUR, title: key, app: "T3 Code", project: "p", focused: false, from: "t3", content: "" });
const keys = (list: Session[]) => list.map(({ key }) => key);

test("the one that talks is in front, and never stands behind itself", () => {
  const { front, behind } = arrange([session("a", "running"), session("b", "finished")], "b", NOW);
  assert.deepEqual([front?.key, keys(behind)], ["b", ["a"]]);
});

test("work in progress is always shown, and old or untouched threads are not", () => {
  const { front, behind } = arrange([session("old work", "running", 90), session("asks", "waiting", 90), session("done long ago", "finished", 13), session("untouched", "idle")], null, NOW);
  assert.deepEqual([front, keys(behind)], [null, ["old work", "asks"]]);
});

test("only three stand behind, and the others are counted", () => {
  const { behind, more } = arrange(["a", "b", "c", "d", "e"].map((key) => session(key, "running")), "a", NOW);
  assert.deepEqual([keys(behind), keys(more)], [["b", "c", "d"], ["e"]]);
});

test("a thread in T3 Code has the colour of the agent that works in it", () => {
  const from = (instanceId: string, model = "m") => originOf({ instanceId, model });
  assert.deepEqual([from("claudeAgent"), from("claudeAgent_work"), from("antigravity"), from("opencode"), from("codex"), from("cursor", "gemini-3-pro")], ["claude", "claude", "gemini", "opencode", "t3", "gemini"]);
  assert.equal(originOf(null), "t3");
});
