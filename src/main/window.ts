// Where the widget's window goes. Only sums, so they can be tested without a screen.

export const WIDTH = 400;
export const START_HEIGHT = 170;
const MIN_HEIGHT = 48;
/** The widget keeps to this too. */
const MAX_HEIGHT = 760;
/** The avatar, at the top in the middle. It must stay on a screen, or the widget can't be dragged back. */
const AVATAR = { width: 120, height: 150 };

export interface Point {
  x: number;
  y: number;
}
export interface Rect extends Point {
  width: number;
  height: number;
}

/** The window height for what the widget asked for, or null when that is not a number. */
export const heightFor = (asked: number): number | null => (Number.isFinite(asked) ? Math.round(Math.min(Math.max(asked, MIN_HEIGHT), MAX_HEIGHT)) : null);

/** Keeps something of this size inside this space. When it does not fit, its start stays in. */
export const within = (at: number, size: number, from: number, space: number) => Math.max(from, Math.min(at, from + space - size));

/** How far in from the window's left side the avatar starts. */
const AVATAR_IN = (WIDTH - AVATAR.width) / 2;
/** The part of the window that must be seen. */
export const avatarOf = (window: Rect): Rect => ({ x: window.x + AVATAR_IN, y: window.y, width: AVATAR.width, height: Math.min(AVATAR.height, window.height) });

/** The nearest place to this one where the whole avatar is on one of the screens. It may be the same place. */
export function reach(window: Rect, areas: Rect[]): Point {
  const avatar = avatarOf(window);
  let best: Point = { x: window.x, y: window.y };
  let shortest = Infinity;
  for (const area of areas) {
    const x = within(avatar.x, avatar.width, area.x, area.width) - AVATAR_IN;
    const y = within(avatar.y, avatar.height, area.y, area.height);
    const far = Math.hypot(x - window.x, y - window.y);
    // Adding 0 turns -0 into 0, which Electron would otherwise refuse.
    if (far < shortest) (shortest = far), (best = { x: Math.round(x) + 0, y: Math.round(y) + 0 });
  }
  return best;
}

/** Where a drag has taken the window: from where it started, plus how far the mouse has gone since. */
export function dragged(from: Point, dx: number, dy: number, height: number, areas: Rect[]): Point | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  return reach({ x: Math.round(from.x + dx), y: Math.round(from.y + dy), width: WIDTH, height }, areas);
}
