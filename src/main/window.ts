// Where the widget's window goes. Only sums, so they can be tested without a screen.

export const WIDTH = 400;
export const START_HEIGHT = 116;
const MIN_HEIGHT = 48;
/** The widget keeps to this too. */
const MAX_HEIGHT = 760;
/** The avatar, at the top in the middle. It must stay on a screen, or the widget can't be dragged back. */
const AVATAR = { width: 72, height: 98 };
/** Side by side, the sessions take this much. */
const ROW_WIDTH = 178;

/** So many sessions stand behind the one in front. No more than that can be pinned, or a pinned one would be hidden. */
export const BEHIND = 3;

/** How big everything can be drawn. */
export const SIZES = [0.8, 1, 1.25, 1.5];
/** What was chosen in the settings, which changes how much room the widget takes. */
export interface Look {
  size: number;
  /** The sessions stand side by side, not behind one another. */
  row: boolean;
}
const USUAL: Look = { size: 1, row: false };
export const widthFor = ({ size }: Look) => Math.round(WIDTH * size);

export interface Point {
  x: number;
  y: number;
}
export interface Rect extends Point {
  width: number;
  height: number;
}

/** The window height for what the widget asked for, or null when that is not a number. */
export const heightFor = (asked: number, { size } = USUAL): number | null => (Number.isFinite(asked) ? Math.round(Math.min(Math.max(asked, MIN_HEIGHT), MAX_HEIGHT) * size) : null);

/** Keeps something of this size inside this space. When it does not fit, its start stays in. */
export const within = (at: number, size: number, from: number, space: number) => Math.max(from, Math.min(at, from + space - size));

/** How wide that part is. */
const seen = ({ size, row }: Look) => Math.round((row ? ROW_WIDTH : AVATAR.width) * size);
const inside = (window: Rect, look: Look) => Math.round((window.width - seen(look)) / 2);
/** The part of the window that must be seen. */
export const avatarOf = (window: Rect, look = USUAL): Rect => ({ x: window.x + inside(window, look), y: window.y, width: seen(look), height: Math.min(Math.round(AVATAR.height * look.size), window.height) });

/** The nearest place to this one where the whole avatar is on one of the screens. It may be the same place. */
export function reach(window: Rect, areas: Rect[], look = USUAL): Point {
  const avatar = avatarOf(window, look);
  let best: Point = { x: window.x, y: window.y };
  let shortest = Infinity;
  for (const area of areas) {
    const x = within(avatar.x, avatar.width, area.x, area.width) - inside(window, look);
    const y = within(avatar.y, avatar.height, area.y, area.height);
    const far = Math.hypot(x - window.x, y - window.y);
    // Adding 0 turns -0 into 0, which Electron would otherwise refuse.
    if (far < shortest) (shortest = far), (best = { x: Math.round(x) + 0, y: Math.round(y) + 0 });
  }
  return best;
}

/** Where a drag has taken the window: from where it started, plus how far the mouse has gone since. */
export function dragged(from: Point, dx: number, dy: number, height: number, areas: Rect[], look = USUAL): Point | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  return reach({ x: Math.round(from.x + dx), y: Math.round(from.y + dy), width: widthFor(look), height }, areas, look);
}
