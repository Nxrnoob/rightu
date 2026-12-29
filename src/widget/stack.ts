// The sessions, as speech bubbles standing behind one another or side by side. The one that talks comes to the front.
import type { View } from "../core/rightu.ts";
import { BEHIND } from "../main/window.ts";
import { Avatar, type Mood, type Who } from "./avatar.ts";

export type Session = View["threads"][number];

/** Rightu itself is in front only while there are no threads at all. */
export const SELF = "";
/** The size of the one in front, and where the others stand: how far up, to the right, and how big. */
const SIZE = 72;
const PLACES = [
  { up: 0, right: 0, scale: 1 },
  { up: 36, right: 3, scale: 0.74 },
  { up: 63, right: 5, scale: 0.6 },
  { up: 84, right: 7, scale: 0.49 },
];
/** Side by side they wait to the left of it. The right is where it listens. */
const IN_A_ROW = [
  { up: 0, right: 0, scale: 1 },
  { up: 0, right: -54, scale: 0.66 },
  { up: 0, right: -91, scale: 0.58 },
  { up: 0, right: -123, scale: 0.5 },
];
const DRAG_PX = 5;
/** Pressing this long without moving means talking, not dragging. */
const HOLD_MS = 160;

export interface Arranged {
  front: Session | null;
  behind: Session[];
  /** There is no room for these. */
  more: Session[];
}

export const isBusy = ({ status }: Session) => status === "running" || status === "waiting";

/** Keeps the updates: sessions that ended while Rightu was watching, and were not clicked since. */
export function noteUpdates(updates: Set<string>, before: Session[], now: Session[]): void {
  const worked = new Set(before.filter(isBusy).map(({ key }) => key));
  for (const { key, status } of now) if (worked.has(key) && (status === "finished" || status === "failed")) updates.add(key);
  for (const key of updates) if (!now.some((thread) => thread.key === key && !isBusy(thread))) updates.delete(key);
}

/**
 * Only sessions that work or wait are shown, the updates until they are clicked, and the pinned ones, which come first and keep their places.
 * One is always in front: when none was chosen, the most recent. The threads come in that order, those that work first.
 */
export function arrange(threads: Session[], chosen: string | null, updates: ReadonlySet<string>, pinned: string[] = []): Arranged {
  const counts = (thread: Session) => isBusy(thread) || updates.has(thread.key);
  const front = threads.find((thread) => thread.key === chosen) ?? threads.find(counts) ?? threads[0] ?? null;
  const others = threads.filter((thread) => thread !== front);
  const kept = pinned.flatMap((key) => others.find((thread) => thread.key === key) ?? []);
  const shown = [...kept, ...others.filter((thread) => !kept.includes(thread) && counts(thread))];
  return { front, behind: shown.slice(0, BEHIND), more: shown.slice(BEHIND) };
}

export const MOODS: Partial<Record<Session["status"], Mood>> = { waiting: "needs", running: "working", failed: "failed" };

export interface Hands {
  press(): void;
  release(): void;
  /** One behind was clicked. */
  focus(key: string): void;
  /** The one in front was clicked, which also makes Rightu quiet. */
  tap(key: string): void;
  dragStart(): void;
  drag(dx: number, dy: number): void;
  /** The number of hidden sessions was clicked. */
  more(): void;
}

interface Standing {
  button: HTMLButtonElement;
  avatar: Avatar;
}

export class Stack {
  #element: HTMLElement;
  #hands: Hands;
  #standing = new Map<string, Standing>();
  #more: HTMLButtonElement;
  #front = SELF;
  row = false;
  /** The list of the hidden sessions was opened with a click, and the same button closes it. */
  open = false;

  constructor(element: HTMLElement, hands: Hands) {
    this.#element = element;
    this.#hands = hands;
    element.style.setProperty("--size", `${SIZE}px`);
    this.#more = document.createElement("button");
    this.#more.type = "button";
    this.#more.className = "more solid";
    this.#more.dataset.key = "more";
    this.#more.onclick = () => hands.more();
    element.append(this.#more);
  }

  show({ front, behind, more }: Arranged, who: Who, mood: Mood): void {
    const all: [string, Session | null][] = [[front?.key ?? SELF, front], ...behind.map((one): [string, Session] => [one.key, one])];
    this.#front = all[0]![0];
    const places = this.row ? IN_A_ROW : PLACES;
    for (const [key, { button, avatar }] of this.#standing) {
      if (all.some(([shown]) => shown === key)) continue;
      this.#standing.delete(key);
      button.classList.add("gone");
      setTimeout(() => (avatar.remove(), button.remove()), 300);
    }
    all.forEach(([key, session], depth) => {
      const { button, avatar } = this.#standing.get(key) ?? this.#add(key);
      const { up, right, scale } = places[depth]!;
      button.style.setProperty("--right", `${right}px`);
      button.style.setProperty("--up", `${-up}px`);
      button.style.setProperty("--scale", String(scale));
      button.style.zIndex = String(10 - depth);
      button.classList.toggle("front", depth === 0);
      button.ariaLabel = depth === 0 ? `Hold to talk${session ? `. ${session.title}` : ""}` : `${session!.title}, ${session!.app}`;
      avatar.set(depth === 0 ? who : session!.from, depth === 0 ? mood : (MOODS[session!.status] ?? "ready"));
    });
    const top = places[all.length - 1]!;
    // The whole row is in the middle, not only the one in front.
    const left = this.row ? -top.right - (SIZE * (1 - top.scale)) / 2 : 0;
    const around = this.#element.parentElement!;
    around.classList.toggle("row-of", this.row);
    around.style.setProperty("--left", `${left}px`);
    around.style.translate = `${left / 2}px 0`;
    // The tops of the bubbles behind need room above the one in front.
    this.#element.style.height = `${SIZE + Math.max(0, top.up - SIZE * (1 - top.scale))}px`;
    this.#more.hidden = !more.length;
    this.#more.textContent = this.open ? "×" : `+${more.length}`;
    this.#more.ariaLabel = this.open ? "Close the list" : `${more.length} more sessions`;
    this.#more.ariaExpanded = String(this.open);
  }

  /** Takes all bubbles away, so that nothing is drawn while the other look is used. */
  clear(): void {
    for (const { button, avatar } of this.#standing.values()) (avatar.remove(), button.remove());
    this.#standing.clear();
    this.#more.hidden = true;
  }

  set level(level: number) {
    const front = this.#standing.get(this.#front);
    if (front) front.avatar.level = level;
  }

  #add(key: string): Standing {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "session solid";
    button.dataset.key = key;
    const avatar = new Avatar(SIZE);
    button.append(avatar.element);
    touch(button, () => key, () => key === this.#front, this.#hands);
    this.#element.append(button);
    const standing = { button, avatar };
    this.#standing.set(key, standing);
    return standing;
  }
}

/** Hold to talk, tap to silence, to put an update away or to bring it forward, and drag to move. */
export function touch(button: HTMLButtonElement, key: () => string, isFront: () => boolean, hands: Hands): void {
  let from: { x: number; y: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let doing: "" | "talking" | "dragging" = "";
  button.onpointerdown = (event) => {
    if (event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    from = { x: event.screenX, y: event.screenY };
    doing = "";
    if (isFront()) timer = setTimeout(() => ((doing = "talking"), hands.press()), HOLD_MS);
  };
  button.onpointermove = (event) => {
    if (!from || doing === "talking") return;
    const [dx, dy] = [event.screenX - from.x, event.screenY - from.y];
    if (!doing) {
      if (Math.hypot(dx, dy) < DRAG_PX) return;
      clearTimeout(timer);
      doing = "dragging";
      hands.dragStart();
    }
    hands.drag(dx, dy);
  };
  const up = (tapped: boolean) => {
    if (!from) return;
    clearTimeout(timer);
    from = null;
    if (doing === "talking") hands.release();
    else if (!doing && tapped) {
      if (isFront()) (hands.press(), hands.release(), hands.tap(key()));
      else hands.focus(key());
    }
  };
  button.onpointerup = () => up(true);
  button.onpointercancel = () => up(false);
  let held = false;
  button.onkeydown = (event) => {
    if ((event.key !== " " && event.key !== "Enter") || event.repeat) return;
    event.preventDefault();
    if (!isFront()) return hands.focus(key());
    held = true;
    hands.press();
  };
  const keyUp = () => held && ((held = false), hands.release());
  button.onkeyup = (event) => {
    if (event.key === " " || event.key === "Enter") keyUp();
  };
  button.onblur = keyUp;
}
