import assert from "node:assert/strict";
import { test } from "node:test";
import { avatarOf, dragged, heightFor, reach, SIZES, WIDTH, widthFor, within, type Rect } from "../src/main/window.ts";

const primary: Rect = { x: 0, y: 25, width: 1440, height: 875 };
const left: Rect = { x: -1920, y: 0, width: 1920, height: 1080 };
const both = [primary, left];
const from = { x: 1020, y: 45 };
const seen = (at: { x: number; y: number }, areas: Rect[]) => {
  const part = avatarOf({ ...at, width: WIDTH, height: 170 });
  return areas.some((area) => part.x >= area.x && part.y >= area.y && part.x + part.width <= area.x + area.width && part.y + part.height <= area.y + area.height);
};

test("height: rounded, kept in range, and not a number is refused", () => {
  assert.equal(heightFor(170.4), 170);
  assert.equal(heightFor(1), 48);
  assert.equal(heightFor(5000), 760);
  assert.equal(heightFor(NaN), null);
  assert.equal(heightFor(Infinity), null);
});

test("a drag follows the mouse in whole pixels", () => {
  assert.deepEqual(dragged(from, -100.4, 30.6, 170, both), { x: 920, y: 76 });
});

test("a drag stops where the avatar would leave the screen, and the rest may hang off", () => {
  assert.deepEqual(dragged(from, 5000, 5000, 170, [primary]), { x: 1440 - 236, y: 900 - 98 });
  assert.deepEqual(dragged(from, -5000, -5000, 170, [primary]), { x: -164, y: 25 });
  assert.deepEqual(dragged(from, 1e300, -1e300, 170, [primary]), { x: 1204, y: 25 });
});

test("it crosses to a screen left of the main one, with negative places", () => {
  assert.deepEqual(dragged(from, -2000, 100, 170, both), { x: -980, y: 145 });
  assert.deepEqual(dragged(from, -9000, -9000, 170, both), { x: -2084, y: 0 });
  for (let dx = 0; dx >= -3500; dx -= 7) assert.ok(seen(dragged(from, dx, 500, 170, both)!, both), `lost at ${dx}`);
});

test("a drag with numbers that are not numbers is ignored", () => {
  assert.equal(dragged(from, NaN, 0, 170, both), null);
  assert.equal(dragged(from, 0, Infinity, 170, both), null);
  assert.equal(dragged(from, "3" as unknown as number, 0, 170, both), null);
});

test("never -0, which Electron refuses", () => {
  assert.ok(Object.is(dragged({ x: 0, y: 0 }, -0, -0.2, 170, [{ ...primary, y: 0 }])!.y, 0));
});

test("with no screens it stays put", () => {
  assert.deepEqual(reach({ ...from, width: WIDTH, height: 170 }, []), from);
});

test("growing at the bottom after a drag moves up, and shrinking goes back", () => {
  const home = dragged(from, 0, 5000, 170, [primary])!.y;
  assert.equal(within(home, 170, primary.y, primary.height), 730);
  assert.equal(within(home, 600, primary.y, primary.height), 300);
  assert.equal(within(home, 170, primary.y, primary.height), 730);
});

test("bigger or smaller, all of the avatar still stays on the screen", () => {
  for (const size of SIZES) {
    const look = { size, row: false };
    const width = widthFor(look);
    const at = dragged({ x: 500, y: 100 }, 5000, 0, heightFor(170, look)!, [primary], look)!;
    const avatar = avatarOf({ ...at, width, height: heightFor(170, look)! }, look);
    assert.equal(avatar.x + avatar.width, primary.x + primary.width);
    assert.equal(heightFor(5000, look), 760 * size);
  }
});

test("side by side takes more room than behind one another", () => {
  const window = { x: 0, y: 0, width: WIDTH, height: 170 };
  assert.deepEqual([avatarOf(window).width, avatarOf(window, { size: 1, row: true }).width], [72, 178]);
});
