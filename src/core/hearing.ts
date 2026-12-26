// Listens in two ways at once. One guesses the language, so what you see while talking is in the
// words you used. The other gets the meaning right in mixed speech. Nothing has to be set.
// Only the second one knows the names to expect. With nothing but noise it "hears" those names, so
// words count only if the first one heard something too.
import { languageFor, LANGUAGES, type Language } from "./languages.ts";
import { off } from "./models.ts";
import { romanize } from "./romanize.ts";
import { Ears } from "./sarvam/ears.ts";

export interface Words {
  text: string;
  /** The same words for the screen. */
  shown: string;
  /** Set when the user has clearly switched to another language. */
  language?: Language;
}

/** The guess can come a little later than the words. It is not worth more waiting than this. */
const GUESS_WAIT_MS = 250;
const SURE = 0.8;

export class Hearing {
  #live: Ears;
  #main: Ears;
  #key: string;
  #language: Language;
  #terms: string[] = [];

  constructor(key: string, language: Language = languageFor("hi-IN")) {
    this.#key = key;
    this.#language = language;
    this.#live = new Ears({ key, language: "auto" });
    this.#main = new Ears({ key, language: language.code });
  }

  async warm(): Promise<void> {
    await Promise.all([this.#main.warm(), this.#live.warm().catch(() => {})]);
  }

  setTerms(terms: string[]): void {
    this.#terms = terms;
    this.#main.setTerms(terms);
  }

  async begin(partial?: (text: string) => void): Promise<Words> {
    const guess = this.#live.begin((text) => partial?.(romanize(text))).catch(() => null);
    const main = await this.#main.begin();
    const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), GUESS_WAIT_MS));
    let heard = await Promise.race([guess, late]);
    // Nothing but expected names is what noise sounds like. Then the other opinion is worth waiting for.
    if (!heard && this.#onlyNames(main.text)) {
      heard = await Promise.race([guess, new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200))]);
      if (!heard) return { text: "", shown: "" };
    }
    const live = heard;
    if (live && !live.text.trim()) return { text: "", shown: "" };
    const other = live && live.confidence > SURE && LANGUAGES.find((entry) => entry.code === live.language);
    // English is understood in every language, so it is no reason to switch.
    if (other && other.code !== "en-IN" && other.code !== this.#language.code) {
      this.#switch(other);
      return { text: live.text, shown: romanize(live.text), language: other };
    }
    // A short word can be taken for an expected name: "haan" became "T3 Code". The one without names knows better.
    if (live && main.text && this.#onlyNames(main.text) && !this.#onlyNames(live.text) && !alikeSound(main.text, live.text)) return { text: live.text, shown: romanize(live.text) };
    return { text: main.text, shown: romanize(main.text) };
  }

  #onlyNames(text: string): boolean {
    const words = (line: string) => line.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    const names = new Set(this.#terms.flatMap(words));
    return words(text).every((word) => names.has(word));
  }

  audio(pcm: Uint8Array): void {
    this.#main.audio(pcm);
    this.#live.audio(pcm);
  }

  end(): void {
    this.#main.end();
    this.#live.end();
  }

  cancel(): void {
    this.#main.cancel();
    this.#live.cancel();
  }

  close(): void {
    this.#main.close();
    this.#live.close();
  }

  #switch(language: Language): void {
    this.#language = language;
    this.#main.close();
    this.#main = new Ears({ key: this.#key, language: language.code });
    this.#main.setTerms(this.#terms);
    this.#main.warm().catch(() => {});
  }
}

/** "D3 code" is "T3 Code" without knowing the name. "Haan" is something else. */
export function alikeSound(a: string, b: string): boolean {
  const plain = (text: string) => romanize(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const [one, other] = [plain(a), plain(b)];
  return off(one, other) <= Math.max(one.length, other.length) * 0.5;
}
