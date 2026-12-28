// The sessions, as speech bubbles standing behind one another. The one that talks comes to the front.
import type { View } from "../core/rightu.ts";
import { Avatar, type Mood, type Who } from "./avatar.ts";

export type Session = View["threads"][number];

/** Rightu itself is in front while no thread is. */
export const SELF = "";
const BEHIND = 3;
const RECENT_MS = 12 * 3_600_000;
/** The size of the one in front, and where the others stand: how far up, to the right, and how big. */
const SIZE = 124;
const PLACES = [
  { up: 0, right: 0, scale: 1 },
  { up: 62, right: 5, scale: 0.74 },
  { up: 108, right: 9, scale: 0.6 },
  { up: 145, right: 12, scale: 0.49 },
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

/** Whoever works or waits is always shown. The others only while they are recent. */
export function arrange(threads: Session[], front: string | null, now: number): Arranged {
  const shown = threads.filter((thread) => thread.key !== front && (thread.status === "running" || thread.status === "waiting" || (thread.status !== "idle" && now - thread.at < RECENT_MS)));
  return { front: threads.find((thread) => thread.key === front) ?? null, behind: shown.slice(0, BEHIND), more: shown.slice(BEHIND) };
}

const MOODS: Partial<Record<Session["status"], Mood>> = { waiting: "needs", running: "thinking" };

export interface Hands {
  press(): void;
  release(): void;
  focus(key: string): void;
  dragStart(): void;
  drag(dx: number, dy: number): void;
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

  constructor(element: HTMLElement, hands: Hands) {
    this.#element = element;
    this.#hands = hands;
    this.#more = document.createElement("button");
    this.#more.type = "button";
    this.#more.className = "more solid";
    this.#more.dataset.key = "more";
    element.append(this.#more);
  }

  show({ front, behind, more }: Arranged, who: Who, mood: Mood): void {
    const all: [string, Session | null][] = [[front?.key ?? SELF, front], ...behind.map((one): [string, Session] => [one.key, one])];
    this.#front = all[0]![0];
    for (const [key, { button, avatar }] of this.#standing) {
      if (all.some(([shown]) => shown === key)) continue;
      this.#standing.delete(key);
      button.classList.add("gone");
      setTimeout(() => (avatar.remove(), button.remove()), 300);
    }
    all.forEach(([key, session], depth) => {
      const { button, avatar } = this.#standing.get(key) ?? this.#add(key);
      const { up, right, scale } = PLACES[depth]!;
      button.style.transform = `translate(${right}px, ${-up}px) scale(${scale})`;
      button.style.zIndex = String(10 - depth);
      button.classList.toggle("front", depth === 0);
      button.ariaLabel = depth === 0 ? `Hold to talk${session ? `. ${session.title}` : ""}` : `${session!.title}, ${session!.app}`;
      avatar.set(depth === 0 ? who : session!.from, depth === 0 ? mood : (MOODS[session!.status] ?? "ready"));
    });
    const top = PLACES[all.length - 1]!;
    // The tops of the bubbles behind need room above the one in front.
    this.#element.style.height = `${SIZE + Math.max(0, top.up - SIZE * (1 - top.scale))}px`;
    this.#more.hidden = !more.length;
    this.#more.textContent = `+${more.length}`;
    this.#more.onclick = () => more[0] && this.#hands.focus(more[0].key);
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

/** Hold to talk, tap to silence or to bring it forward, and drag to move. */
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
      if (isFront()) (hands.press(), hands.release());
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
