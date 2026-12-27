// A pill with one line of text that moves along as it is spoken, like a teleprompter. Hovering shows all of it.

/** Where the current word sits, across the pill. */
const AT = 0.6;
/** How quickly the text catches up with its place, in ms. */
const EASE_MS = 220;
const FADE_MS = 180;
const GROW_MS = 220;
/** After the user scrolls the open pill, it is left alone for a while. */
const SCROLL_REST_MS = 3000;

/** Runs of spaces count as one space. `from` says where each character was before. */
function squeeze(text: string): { text: string; from: number[] } {
  let out = "";
  const from: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const space = /\s/.test(text[i]!);
    if (space && (out === "" || out.endsWith(" "))) continue;
    out += space ? " " : text[i];
    from.push(i);
  }
  return { text: out, from };
}

/** A number takes longer to say than to write: "365". */
const DIGIT = 6;

/** How many characters are said when this share of the time is over. */
function reached(text: string, share: number): number {
  const weigh = (character: string) => (/\d/.test(character) ? DIGIT : 1);
  let left = Math.max(0, share) * [...text].reduce((sum, character) => sum + weigh(character), 0);
  let count = 0;
  for (const character of text) {
    if (left < weigh(character) / 2) break;
    left -= weigh(character);
    count++;
  }
  return count;
}

/** How far into the full text the voice is. Sentences that are not in it are passed over. */
export function charsSaid(full: string, lines: { text: string; said: number }[]): number {
  const all = squeeze(full);
  let after = 0;
  let done = 0;
  for (const line of lines) {
    const text = squeeze(line.text).text.trimEnd();
    const at = text ? all.text.indexOf(text, after) : -1;
    if (at < 0) continue;
    after = at + text.length;
    // Its sound can be here long before its turn comes.
    if (!line.said) continue;
    done = Math.max(done, at + reached(text, line.said));
  }
  if (done >= all.text.trimEnd().length && done > 0) return full.length;
  return all.from[done] ?? full.length;
}

interface Word {
  element: HTMLSpanElement;
  text: string;
  start: number;
  left: number;
  width: number;
}

export class Prompter {
  readonly element: HTMLElement;
  #kind: "said" | "heard";
  #view: HTMLElement;
  #track: HTMLElement;
  #read: HTMLElement;
  #words: Word[] = [];
  #text = "";
  #done: number | null = null;
  #current = -1;
  /** How far the line has moved to the left, and where it is going. */
  #x = 0;
  #target = 0;
  #frame = 0;
  #then = 0;
  /** Go there at once, for text that nobody has seen yet. */
  #snap = true;
  #hover = false;
  #focus = false;
  #open = false;
  #growing: Animation | null = null;
  #hiding: ReturnType<typeof setTimeout> | undefined;
  #scrolled = 0;
  #calm: MediaQueryList;

  constructor(kind: "said" | "heard") {
    this.#kind = kind;
    this.#calm = matchMedia("(prefers-reduced-motion: reduce)");
    const make = (name: string) => {
      const element = document.createElement("div");
      element.className = name;
      return element;
    };
    this.element = make(`pill ${kind} solid`);
    this.element.tabIndex = 0;
    this.element.hidden = true;
    this.#view = make("pill-view");
    this.#track = make("pill-track");
    this.#read = make("pill-read");
    this.#view.setAttribute("aria-hidden", "true");
    if (kind === "said") this.#read.setAttribute("aria-live", "polite");
    this.#view.append(this.#track);
    this.element.append(this.#view, this.#read);

    const over = (hover: boolean, focus: boolean) => {
      this.#hover = hover;
      this.#focus = focus;
      this.#toggle();
    };
    this.element.addEventListener("pointerenter", () => over(true, this.#focus));
    this.element.addEventListener("pointerleave", () => over(false, this.#focus));
    this.element.addEventListener("focus", () => over(this.#hover, this.element.matches(":focus-visible")));
    this.element.addEventListener("blur", () => over(this.#hover, false));
    for (const name of ["wheel", "pointerdown", "keydown"]) this.#view.addEventListener(name, () => (this.#scrolled = Date.now()), { passive: true });
    this.#view.addEventListener("scroll", () => this.#fadeEnds(), { passive: true });
    this.element.addEventListener("keydown", (event) => {
      const by = { ArrowDown: 42, ArrowUp: -42 }[event.key];
      if (!by || !this.#open) return;
      event.preventDefault();
      this.#scrolled = Date.now();
      this.#view.scrollTop += by;
    });
    // The container can become narrower at any time, and the font can arrive late.
    const resized = new ResizeObserver(() => {
      if (!this.#growing) this.#layout();
    });
    resized.observe(this.#view);
    resized.observe(this.#track);
  }

  /** `done`: how many characters were spoken. null when that isn't known: then the newest words are current. */
  show(text: string, done: number | null): void {
    const fresh = this.element.hidden !== false || this.#hiding !== undefined;
    clearTimeout(this.#hiding);
    this.#hiding = undefined;
    this.element.classList.remove("pill-gone");
    const changed = text !== this.#text;
    if (fresh) this.#snap = true;
    this.element.hidden = false;
    if (changed) this.#write(text, fresh);
    else if (done === this.#done && !fresh) return;
    this.#done = done;
    this.#mark();
    if (fresh) this.element.animate([{ opacity: 0 }, { opacity: 1 }], FADE_MS);
    if (changed) this.#toggle();
    this.#layout();
  }

  /** Fades out, then display none. */
  hide(): void {
    if (this.element.hidden || this.#hiding !== undefined) return;
    this.element.classList.add("pill-gone");
    this.#hiding = setTimeout(() => {
      this.#hiding = undefined;
      this.element.hidden = true;
      this.element.classList.remove("pill-gone", "pill-open");
      this.#open = this.#hover = this.#focus = false;
      cancelAnimationFrame(this.#frame);
      this.#frame = 0;
    }, FADE_MS);
  }

  /** Words that stay keep their element, so a revision by speech recognition changes only what it must. */
  #write(text: string, fresh: boolean): void {
    const found = [...text.matchAll(/\S+/g)];
    const before = this.#words.length;
    let same = 0;
    while (same < found.length && this.#words[same]?.text === found[same]![0]) same++;
    // Something else altogether starts at the beginning.
    if (same === 0 && found.length < before / 2) this.#snap = true;
    found.forEach((match, i) => {
      let word = this.#words[i];
      if (!word) {
        const element = document.createElement("span");
        element.className = "pill-word";
        if (this.#kind === "heard" && !fresh) element.classList.add("pill-new");
        this.#track.append(i ? " " : "", element);
        word = this.#words[i] = { element, text: "", start: 0, left: 0, width: 0 };
      }
      if (word.text !== match[0]) word.element.textContent = word.text = match[0];
      word.start = match.index;
    });
    while (this.#words.length > found.length) {
      const { element } = this.#words.pop()!;
      element.previousSibling?.remove(); // The space.
      element.remove();
    }
    // A screen reader is given only what was added.
    const added = this.#text && text.startsWith(this.#text);
    if (added) this.#read.append(text.slice(this.#text.length));
    else this.#read.textContent = text;
    this.#text = text;
  }

  #mark(): void {
    const done = this.#done;
    const count = this.#words.length;
    let current = count - 1;
    if (done !== null) while (current > 0 && this.#words[current]!.start > done) current--;
    const over = done !== null && done >= this.#text.trimEnd().length;
    this.#words.forEach(({ element }, i) => {
      let tone = "";
      if (this.#kind === "heard") tone = i >= count - 2 ? "pill-fresh" : "";
      else if (done === null) tone = i >= count - 3 ? "pill-now" : "";
      else if (!over && i === current) tone = "pill-now";
      else if (!over && i === current - 1) tone = "pill-just";
      else if (i > current) tone = "pill-next";
      for (const name of ["pill-now", "pill-just", "pill-next", "pill-fresh"]) element.classList.toggle(name, name === tone);
    });
    const moved = current !== this.#current;
    this.#current = current;
    if (moved) this.#follow();
  }

  /** Keeps the spoken place in view while the pill is open. */
  #follow(now = false): void {
    const word = this.#words[this.#current];
    if (!this.#open || !word || (!now && Date.now() - this.#scrolled < SCROLL_REST_MS)) return;
    const top = Math.max(0, word.element.offsetTop - this.#view.clientHeight * AT);
    this.#view.scrollTo({ top, behavior: now || this.#calm.matches ? "auto" : "smooth" });
  }

  #toggle(): void {
    if (this.element.hidden) return;
    const wanted = this.#hover || this.#focus;
    // A line that fits is already all there.
    const open = wanted && (this.#open || this.#track.offsetWidth > this.#view.clientWidth + 1);
    if (open === this.#open) return;
    const from = { width: `${this.element.offsetWidth}px`, height: `${this.element.offsetHeight}px` };
    this.#growing?.cancel();
    this.#growing = null;
    this.#open = open;
    this.#view.scrollTop = 0;
    this.#view.classList.remove("pill-cut-top", "pill-cut-bottom");
    this.element.classList.toggle("pill-open", open);
    this.#snap = true;
    this.#layout();
    this.#follow(true);
    if (this.#calm.matches) return;
    const to = { width: `${this.element.offsetWidth}px`, height: `${this.element.offsetHeight}px` };
    const growing = (this.#growing = this.element.animate([from, to], { duration: GROW_MS, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }));
    growing.onfinish = () => {
      this.#growing = null;
      this.#snap = !this.#open;
      this.#layout();
    };
  }

  /** Measures, and sets where the line should be. Frames after this only move it. */
  #layout(): void {
    const room = this.#view.clientWidth;
    if (!room) return;
    if (this.#open) {
      this.#move(0);
      this.#follow();
      return this.#fadeEnds();
    }
    const width = this.#track.offsetWidth;
    const end = Math.max(0, width - room);
    for (const word of this.#words) {
      word.left = word.element.offsetLeft;
      word.width = word.element.offsetWidth;
    }
    let place = width;
    const word = this.#words[this.#current];
    if (this.#done !== null && word) place = word.left + word.width * Math.min(1, Math.max(0, (this.#done - word.start) / word.text.length));
    const clamp = (x: number) => Math.min(end, Math.max(0, x));
    if (this.#done === null) this.#target = end;
    else if (!this.#calm.matches) this.#target = clamp(place - room * AT);
    else {
      // No sliding: the next phrase appears when the voice nears the edge.
      const out = this.#snap || place - this.#target > room * 0.85 || place < this.#target;
      this.#target = clamp(out ? place - room * 0.15 : this.#target);
    }
    if (this.#snap || this.#calm.matches) {
      this.#snap = false;
      this.#move(this.#target);
    } else if (!this.#frame && this.#target !== this.#x) {
      this.#then = performance.now();
      this.#frame = requestAnimationFrame(this.#step);
    } else this.#edges(end);
  }

  #step = (now: number): void => {
    const share = 1 - Math.exp(-Math.min(64, Math.max(0, now - this.#then)) / EASE_MS);
    this.#then = now;
    const next = this.#x + (this.#target - this.#x) * share;
    const there = Math.abs(this.#target - next) < 0.4;
    this.#frame = 0;
    this.#move(there ? this.#target : next);
    if (!there) this.#frame = requestAnimationFrame(this.#step);
  };

  #move(x: number): void {
    if (this.#open) {
      cancelAnimationFrame(this.#frame);
      this.#frame = 0;
    }
    this.#x = x;
    this.#track.style.transform = x ? `translate3d(${-x}px, 0, 0)` : "";
    this.#edges(Math.max(0, this.#track.offsetWidth - this.#view.clientWidth));
  }

  #fadeEnds(): void {
    const { scrollTop, scrollHeight, clientHeight } = this.#view;
    this.#view.classList.toggle("pill-cut-top", this.#open && scrollTop > 1);
    this.#view.classList.toggle("pill-cut-bottom", this.#open && scrollTop < scrollHeight - clientHeight - 1);
  }

  /** The edges fade only where text is cut off. */
  #edges(end: number): void {
    this.#view.classList.toggle("pill-cut-left", !this.#open && this.#x > 0.5);
    this.#view.classList.toggle("pill-cut-right", !this.#open && this.#x < end - 0.5);
  }
}
