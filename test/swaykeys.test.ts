import assert from "node:assert/strict";
import { test } from "node:test";
import { forSway, keyTaken } from "../src/main/swaykeys.ts";

const config = `
set $mod Mod4
bindsym $mod+grave exec overlay
bindsym --release --no-repeat $mod+Shift+s exec shot
# bindsym $mod+z nothing
`;

test("a key that Sway already uses is found, however it is written", () => {
  for (const key of ["Mod4+grave", "mod4+Grave", "Super+grave", "Shift+Mod4+s"]) assert.equal(keyTaken(config, key), true, key);
  for (const key of ["Mod4+z", "Mod4+s", "Mod1+grave"]) assert.equal(keyTaken(config, key), false, key);
});

test("a recorded key is written the way Sway does", () => {
  assert.deepEqual(["Super+K", "Control+Shift+Space", "Alt+/", "Super+num4", "F9"].map(forSway), ["Mod4+k", "Ctrl+Shift+space", "Alt+slash", "Mod4+KP_4", "F9"]);
});
