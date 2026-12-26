// Models and how hard they think. Finds the one somebody said, the way speech recognition wrote it.
import { romanize } from "./romanize.ts";

export interface Model {
  /** "<provider>/<model>", as the app knows it. */
  id: string;
  name: string;
  provider: string;
  /** Such as low, high and max. Apps call it effort, reasoning or variant. Empty when there is no choice. */
  efforts: string[];
}

export interface Use {
  /** A `Model` id. */
  model: string;
  effort?: string;
}

const ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultrathink"];

/** The effort itself if the model has it, else the next lower one, else the lowest it has. */
export function closestEffort(wanted: string, has: string[]): string | undefined {
  if (has.includes(wanted)) return wanted;
  const rank = (effort: string) => ORDER.indexOf(effort);
  const known = has.filter((effort) => rank(effort) >= 0).sort((a, b) => rank(a) - rank(b));
  if (rank(wanted) < 0) return undefined;
  return known.findLast((effort) => rank(effort) < rank(wanted)) ?? known[0];
}

export function effortName(effort: string): string {
  return effort === "xhigh" ? "extra high" : effort;
}

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** Words many models share. They tell two apart, but none is enough to find one. */
const SHARED = new Set(["flash", "pro", "fast", "free", "mini", "max", "code", "chat", "preview", "latest", "economy", "interactive", "lightning", "thinking", "instruct", "high", "low", "medium", "model", "the", "new", "open"]);

function pieces(text: string): string[] {
  return romanize(text)
    .toLowerCase()
    .replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/g, (word) => String(NUMBERS.indexOf(word)))
    .replace(/(\d)\s*(?:point|dot|\.)\s*(\d)/g, "$1.$2")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-z])/g, "$1 $2")
    .match(/\d+(?:\.\d+)?|\p{L}+/gu) ?? [];
}

/** The models that could be meant, likeliest first. The one from the provider in use comes before its doubles. */
export function likelyModels(text: string, models: Model[], provider?: string, most = 14): Model[] {
  const said = pieces(text);
  const joined = new Set(said.flatMap((_, i) => [1, 2, 3].map((size) => said.slice(i, i + size).join(""))));
  const heard = (word: string) => joined.has(word) || (word.length > 4 && [...joined].some((other) => Math.abs(other.length - word.length) < 3 && off(word, other) <= Math.floor(word.length / 4)));
  const found = models.flatMap((model) => {
    const words = [...new Set(pieces(model.name))].filter((word) => word !== "v");
    const hits = words.filter(heard);
    if (!hits.some((word) => /\p{L}/u.test(word) && !SHARED.has(word))) return [];
    return [{ model, score: hits.length - (words.length - hits.length) * 0.4 + (model.provider === provider ? 0.2 : 0) }];
  });
  found.sort((a, b) => b.score - a.score);
  const names = new Set<string>();
  return found.flatMap(({ model }) => {
    const name = pieces(model.name).join(" ");
    if (names.has(name)) return [];
    names.add(name);
    return [model];
  }).slice(0, most);
}

/** How many letters have to change to get from one word to the other. */
export function off(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}
