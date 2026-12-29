import assert from "node:assert/strict";
import { test } from "node:test";
import { written } from "../src/main/keys.ts";
import { pressed, type Pressed } from "../src/widget/keyfield.ts";

const press = (code: string, held: Partial<Pressed> = {}): Pressed => ({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...held });
const shortcut = (event: Pressed, mac = true, layout?: Map<string, string>) => {
  const { held, key } = pressed(event, mac, layout);
  return key && written([...held, key].join("+"));
};

test("pressed keys become a shortcut, whatever they would have typed", () => {
  assert.equal(shortcut(press("KeyK", { altKey: true })), "Alt+K");
  assert.equal(shortcut(press("Space", { metaKey: true, shiftKey: true })), "Shift+Command+Space");
  assert.equal(shortcut(press("Space", { metaKey: true }), false), "Super+Space");
  assert.equal(shortcut(press("Digit2", { ctrlKey: true, shiftKey: true })), "Control+Shift+2");
  assert.equal(shortcut(press("Slash", { ctrlKey: true })), "Control+/");
  assert.equal(shortcut(press("Numpad4", { metaKey: true })), "Command+Num4");
  assert.equal(shortcut(press("ArrowUp", { metaKey: true })), "Command+Up");
  assert.equal(shortcut(press("F5")), "F5");
});

test("only modifiers are not a key yet, and typing keys need one", () => {
  assert.deepEqual(pressed(press("ShiftLeft", { shiftKey: true, metaKey: true }), true), { held: ["Shift", "Command"], key: "" });
  assert.equal(shortcut(press("KeyK")), null);
  assert.equal(shortcut(press("KeyK", { shiftKey: true })), null);
  assert.equal(shortcut(press("KeyQ", { altGraph: true, ctrlKey: true, altKey: true }), false), null, "AltGr types signs");
});

test("on another keyboard layout, what is printed on the key counts", () => {
  const french = new Map([["KeyQ", "a"], ["Equal", "+"]]);
  assert.equal(shortcut(press("KeyQ", { metaKey: true }), true, french), "Command+A");
  assert.equal(shortcut(press("Equal", { metaKey: true }), true, french), "Command+Plus");
  assert.equal(shortcut(press("KeyK", { metaKey: true }), true, new Map([["KeyK", "л"]])), "Command+K");
});
