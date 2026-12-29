// Electron says when a shortcut is pressed, but not when it is let go. On a Mac, this looks at the
// keyboard until that happens. It only runs while the key is down, and needs no permission.
import { execFile } from "node:child_process";

/** "tap": already up again. "unseen": the Mac doesn't show the key, so nobody knows. */
export type Released = "up" | "tap" | "unseen";

const LONGEST_S = 95;
/** The argument says whether the shortcut has a modifier. Those can always be seen. */
export const LOOK = `function run([modifier]) {
  ObjC.import("CoreGraphics"); ObjC.import("Foundation");
  const MODIFIERS = 0x1e0000;
  const flags = () => Number($.CGEventSourceFlagsState(0)) & MODIFIERS;
  const down = (key) => $.CGEventSourceKeyState(0, key);
  const held = [], signs = flags();
  // 54 to 63 are the modifiers themselves.
  for (let key = 0; key < 128; key++) if ((key < 54 || key > 63) && down(key)) held.push(key);
  if (!held.length && !signs) return modifier === "yes" ? "tap" : "unseen";
  for (const end = Date.now() + ${LONGEST_S * 1000}; Date.now() < end; $.NSThread.sleepForTimeInterval(0.02)) {
    if ((flags() & signs) !== signs || !held.every(down)) break;
  }
  return "up";
}`;

/** Calls back once, unless it is stopped before that. */
export function watchKeyUp(shortcut: string, done: (how: Released) => void): () => void {
  let stopped = false;
  const child = execFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", LOOK, shortcut.includes("+") ? "yes" : "no"], { timeout: (LONGEST_S + 5) * 1000 }, (error, out) => {
    if (stopped) return;
    const said = out.trim();
    done(!error && (said === "up" || said === "tap") ? said : "unseen");
  });
  return () => {
    stopped = true;
    child.kill();
  };
}
