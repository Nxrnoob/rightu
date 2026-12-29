// Which sessions stand on screen, and in whose colour.
import assert from "node:assert/strict";
import test from "node:test";
import { originOf } from "../src/connectors/t3code.ts";
import { arrange, noteUpdates, type Session } from "../src/widget/stack.ts";

const NOW = 1_800_000_000_000;
const NONE = new Set<string>();
const session = (key: string, status: Session["status"]): Session => ({ key, status, at: NOW, title: key, app: "T3 Code", project: "p", focused: false, from: "t3", content: "" });
const keys = (list: Session[]) => list.map(({ key }) => key);

test("the one that talks is in front, and never stands behind itself", () => {
  const { front, behind } = arrange([session("a", "running"), session("b", "finished")], "b", NONE);
  assert.deepEqual([front?.key, keys(behind)], ["b", ["a"]]);
});

test("only sessions that work or wait are shown", () => {
  const { front, behind, more } = arrange([session("asks", "waiting"), session("works", "running"), session("done", "finished"), session("broke", "failed"), session("untouched", "idle")], null, NONE);
  assert.deepEqual([front?.key, keys(behind), more], ["asks", ["works"], []]);
});

test("when nothing works, the most recent one is still there, alone", () => {
  const { front, behind } = arrange([session("latest", "finished"), session("older", "finished")], null, NONE);
  assert.deepEqual([front?.key, behind], ["latest", []]);
  assert.equal(arrange([], null, NONE).front, null);
});

test("a session that ends stays as an update until it is clicked or works again", () => {
  const updates = new Set<string>();
  const before = [session("a", "running"), session("b", "waiting"), session("c", "running"), session("old", "finished")];
  const now = [session("works", "running"), session("a", "finished"), session("b", "failed"), session("c", "stopped"), session("old", "finished")];
  noteUpdates(updates, before, now);
  assert.deepEqual([...updates], ["a", "b"]);
  assert.deepEqual(keys(arrange(now, null, updates).behind), ["a", "b"]);
  updates.delete("a");
  assert.deepEqual(keys(arrange(now, null, updates).behind), ["b"]);
  noteUpdates(updates, now, [session("b", "running")]);
  assert.deepEqual([...updates], []);
  // What had ended before Rightu started is no news.
  noteUpdates(updates, [], now);
  assert.deepEqual([...updates], []);
});

test("only three stand behind, and the others are counted", () => {
  const { behind, more } = arrange(["a", "b", "c", "d", "e"].map((key) => session(key, "running")), "a", NONE);
  assert.deepEqual([keys(behind), keys(more)], [["b", "c", "d"], ["e"]]);
});

test("pinned sessions always stand behind the one in front, first and in their own order", () => {
  const all = [session("a", "running"), session("b", "running"), session("c", "waiting"), session("old", "finished"), session("quiet", "idle")];
  const shown = (front: string | null, pinned: string[]) => {
    const { behind, more } = arrange(all, front, NONE, pinned);
    return [keys(behind), keys(more)];
  };
  assert.deepEqual(shown(null, ["quiet", "old"]), [["quiet", "old", "b"], ["c"]]);
  assert.deepEqual(shown("old", ["quiet", "old"]), [["quiet", "a", "b"], ["c"]]);
  assert.deepEqual(shown("a", ["gone", "old"]), [["old", "b", "c"], []]);
});

test("a thread in T3 Code has the colour of the agent that works in it", () => {
  const from = (instanceId: string, model = "m") => originOf({ instanceId, model });
  assert.deepEqual([from("claudeAgent"), from("claudeAgent_work"), from("antigravity"), from("opencode"), from("codex"), from("cursor", "gemini-3-pro")], ["claude", "claude", "gemini", "opencode", "t3", "gemini"]);
  assert.equal(originOf(null), "t3");
});
