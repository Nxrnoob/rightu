// The small look: a tiny screen of dots in a black bar. The dots have the colour of the agent that is
// talked with, and move with the voice. The other sessions are small marks beside it.
import type { Mood, Who } from "./avatar.ts";
import { SELF, touch, type Arranged, type Hands, type Session } from "./stack.ts";

const COLOURS: Record<Who, string> = { rightu: "#7df0c0", t3: "#ff6fb8", claude: "#ff8f6f", gemini: "#8c98ff", opencode: "#e6e3de" };
const COLUMNS = 8;
const ROWS = 5;
const GAP = 5;
const WIDTH = 40;
const HEIGHT = 26;
/** A question mark, for when it waits for an answer. */
const ASKS = ["..XX....", "....X...", "...X....", "........", "...X...."];
/** How many frames later the voice reaches the next column. It spreads from the middle. */
const SPREAD = 2;

export class Dots {
  readonly words: HTMLElement;
  #button: HTMLButtonElement;
  #pen: CanvasRenderingContext2D;
  #marks: HTMLElement;
  #marked = "";
  #hands: Hands;
  #front = SELF;
  #who: Who = "rightu";
  #mood: Mood = "ready";
  #working = false;
  #heard: number[] = [];
  #frame = 0;
  #calm = matchMedia("(prefers-reduced-motion: reduce)");
  level = 0;

  constructor(element: HTMLElement, hands: Hands) {
    this.#hands = hands;
    this.#button = document.createElement("button");
    this.#button.type = "button";
    this.#button.className = "screen";
    const canvas = document.createElement("canvas");
    const sharp = Math.max(2, devicePixelRatio);
    [canvas.width, canvas.height] = [WIDTH * sharp, HEIGHT * sharp];
    this.#pen = canvas.getContext("2d")!;
    this.#pen.scale(sharp, sharp);
    this.#button.append(canvas);
    touch(this.#button, () => this.#front, () => true, hands);
    this.words = document.createElement("div");
    this.words.className = "says";
    this.#marks = document.createElement("div");
    this.#marks.className = "marks";
    element.append(this.#button, this.words, this.#marks);
  }

  show({ front, behind, more }: Arranged, who: Who, mood: Mood, status: Record<Session["status"], string>): void {
    this.#front = front?.key ?? SELF;
    this.#who = who;
    this.#mood = mood;
    this.#working = front?.status === "running";
    this.#button.dataset.key = this.#front;
    this.#button.ariaLabel = `Hold to talk${front ? `. ${front.title}` : ""}`;
    // Drawn again only when something changed, or a click on a mark could be lost.
    const now = JSON.stringify([behind.map(({ key, from, status, title }) => [key, from, status, title]), more.length, more[0]?.key]);
    if (now !== this.#marked) {
      this.#marked = now;
      this.#marks.replaceChildren(...behind.map((one) => this.#mark(one.key, `${one.from} is-${one.status}`, `${one.title}, ${one.app}, ${status[one.status]}`)));
      if (more.length) {
        const rest = this.#mark("more", "count", `${more.length} more`, () => more[0] && this.#hands.focus(more[0].key));
        rest.textContent = `+${more.length}`;
        this.#marks.append(rest);
      }
    }
    this.#run();
  }

  #mark(key: string, kind: string, label: string, act = () => this.#hands.focus(key)): HTMLButtonElement {
    const mark = document.createElement("button");
    mark.type = "button";
    mark.className = `mark ${kind}`;
    mark.dataset.key = key;
    mark.ariaLabel = label;
    mark.onclick = act;
    return mark;
  }

  #run(): void {
    this.#frame ||= requestAnimationFrame(this.#draw);
  }

  /** Runs only while something moves. At rest, nothing is drawn. */
  #draw = (now: number): void => {
    this.#frame = 0;
    const loud = this.#mood === "listening" || this.#mood === "speaking" ? Math.min(1, Math.pow(this.level, 0.7) * 1.2) : 0;
    const before = this.#heard[0] ?? 0;
    this.#heard.unshift(before + (loud - before) * (loud > before ? 0.5 : 0.16));
    this.#heard.length = Math.min(this.#heard.length, COLUMNS * SPREAD);
    const moving = this.#heard.some((one) => one > 0.01);
    const thinking = this.#mood === "thinking" && !this.#calm.matches;

    const pen = this.#pen;
    pen.clearRect(0, 0, WIDTH, HEIGHT);
    pen.fillStyle = COLOURS[this.#who];
    for (let column = 0; column < COLUMNS; column++) {
      for (let row = 0; row < ROWS; row++) {
        pen.globalAlpha = 0.16 + 0.84 * Math.min(1, Math.max(0, this.#lit(column, row, now, moving)));
        pen.beginPath();
        pen.arc(2.5 + column * GAP, HEIGHT / 2 + (row - 2) * GAP, 1.6, 0, 7);
        pen.fill();
      }
    }
    if (moving || thinking || this.#mood === "listening" || this.#mood === "speaking") this.#run();
  };

  #lit(column: number, row: number, now: number, moving: boolean): number {
    const off = Math.abs(row - 2);
    if (this.#mood === "needs" && !moving) return ASKS[row]![column] === "X" ? 1 : 0;
    if (this.#mood === "asleep") return off ? 0 : 0.2;
    if (this.#mood === "thinking") {
      const at = this.#calm.matches ? 3.5 : 3.5 - 4 * Math.cos(now / 380);
      return off ? 0 : 1.1 - Math.abs(column - at) * 0.45;
    }
    const from = Math.abs(column - (COLUMNS - 1) / 2);
    const heard = this.#heard[Math.round(from * SPREAD)] ?? 0;
    // Work in the background: every other dot. It doesn't move, so that it doesn't distract.
    const rest = off ? 0 : this.#working && !moving && column % 2 ? 0.1 : 0.55;
    return heard * (3.4 - from * 0.35) - off + rest;
  }
}
