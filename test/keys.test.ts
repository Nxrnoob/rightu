import assert from "node:assert/strict";
import { test } from "node:test";
import { readable, written } from "../src/main/keys.ts";

test("a shortcut can be written the way a Mac shows it, or in words", () => {
  for (const text of ["⇧⌘Space", "⌘ ⇧ Space", "cmd shift space", "Command+Shift+Space", "Cmd + Shift + Space"]) assert.equal(written(text), "Shift+Command+Space", text);
  assert.equal(written("CommandOrControl+Shift+Alt+Space"), "Alt+Shift+CommandOrControl+Space");
  assert.equal(written("option k"), "Alt+K");
  assert.equal(written("F5"), "F5");
  assert.equal(written("ctrl+/"), "Control+/");
});

test("a key that would be taken away from typing is refused", () => {
  for (const text of ["", "K", "Space", "Foo+K", "shift k", "altgr q", "⌘", "⌘ K L", "hello", "⌘ é"]) assert.equal(written(text), null, text);
});

test("what is shown can be typed back", () => {
  assert.equal(readable("CommandOrControl+Shift+Space", "darwin"), "⇧ ⌘ Space");
  assert.equal(readable("CommandOrControl+Shift+Alt+Space", "darwin"), "⌥ ⇧ ⌘ Space");
  assert.equal(readable("CommandOrControl+Shift+Space", "linux"), "Ctrl + Shift + Space");
  assert.equal(written(readable("CommandOrControl+Shift+Alt+Space", "darwin")), "Alt+Shift+Command+Space");
  assert.equal(written(readable("CommandOrControl+Shift+Alt+Space", "win32")), "Control+Alt+Shift+Space");
});
