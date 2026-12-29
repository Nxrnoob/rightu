// Asks this Mac about its keyboard. Somebody can be typing during the tests, and then it is "up".
import assert from "node:assert/strict";
import { test } from "node:test";
import { watchKeyUp, type Released } from "../src/main/keyup.ts";

const skip = process.platform !== "darwin" && "only a Mac has this";
const ask = (shortcut: string) => new Promise<Released>((resolve) => watchKeyUp(shortcut, resolve));

test("a key that is up again was a tap, and without a modifier nobody can know", { skip }, async () => {
  const [one, other] = await Promise.all([ask("Shift+Command+F20"), ask("F20")]);
  assert.match(one, /^(tap|up)$/);
  assert.match(other, /^(unseen|up)$/);
});

test("stopped, it never calls back", { skip }, async () => {
  let called = false;
  watchKeyUp("Command+F20", () => (called = true))();
  await ask("F20");
  assert.equal(called, false);
});
