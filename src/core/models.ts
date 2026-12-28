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
    .replace(/(\d)-(\d)(?!\d)/g, "$1.$2") // "V4-1"
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-z])/g, "$1 $2")
    .match(/\d+(?:\.\d+)?|\p{L}+/gu) ?? [];
}

/** The models that could be meant, likeliest first. The one from the provider in use comes before its doubles. */
export function likelyModels(text: string, models: Model[], providers: string[] = [], most = 14): Model[] {
  const said = pieces(text);
  const joined = new Set(said.flatMap((_, i) => [1, 2, 3].map((size) => said.slice(i, i + size).join(""))));
  const heard = (word: string) => joined.has(word) || (word.length > 4 && [...joined].some((other) => Math.abs(other.length - word.length) < 3 && off(word, other) <= Math.floor(word.length / 4)));
  const found = models.flatMap((model) => {
    const words = [...new Set(pieces(model.name))].filter((word) => word !== "v");
    const hits = words.filter(heard);
    if (!hits.some((word) => /\p{L}/u.test(word) && !SHARED.has(word))) return [];
    return [{ model, score: hits.length - (words.length - hits.length) * 0.4 + (providers.includes(model.provider) ? 0.3 - Math.min(providers.indexOf(model.provider), 5) * 0.05 : 0) }];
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

/** Words that make another model of it. Nobody means "Fast" or "Free" without saying so. */
const KINDS = new Set(["fast", "free", "economy", "mini", "nano", "lite", "preview", "thinking", "turbo", "plus", "pro", "flash", "max", "high", "low", "medium", "lightning", "instant"]);

const plain = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** OpenCode's own provider is called Zen. "OpenCode" alone is nearly always the app. */
const SPOKEN: Record<string, string> = { opencode: "opencodezen", claudeAgent: "claudecode" };
const NAMES: Record<string, string> = { "opencode-go": "OpenCode Go", opencode: "OpenCode Zen", claudeAgent: "Claude", openai: "OpenAI", openrouter: "OpenRouter" };
export const providerName = (provider: string): string => NAMES[provider] ?? provider.replace(/[-_]+/g, " ").replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase());

/** The provider that was said, as in "DeepSeek in OpenCode Go". "OpenCode-AI" is how that is sometimes heard. */
export function providerSaid(text: string, models: Model[]): string | undefined {
  const said = pieces(text);
  const groups = said.flatMap((_, i) => [1, 2, 3].map((size) => said.slice(i, i + size)));
  const joined = new Set(groups.map((group) => group.join("")));
  const providers = [...new Set(models.map((model) => model.provider))].map((id) => ({ id, name: SPOKEN[id] ?? plain(id) })).sort((a, b) => b.name.length - a.name.length);
  const exact = providers.find(({ name }) => joined.has(name));
  if (exact || !/\bproviders?\b/i.test(text)) return exact?.id;
  const heard = groups.filter((group) => !/^(?:to|in|on|is|it|so|of|or|as|at|me|an|and|the)$/.test(group.at(-1) ?? "")).map((group) => group.join(""));
  return providers.find(({ name }) => name.length > 7 && heard.some((other) => other.length === name.length && off(name, other) <= 2))?.id;
}

/** The same model from every provider that has it, this one included. */
export function doubles(model: Model, models: Model[]): Model[] {
  const name = pieces(model.name).join(" ");
  const same = models.filter((one) => pieces(one.name).join(" ") === name);
  return same.filter((one, i) => same.findIndex((other) => other.provider === one.provider) === i);
}

/** The same model from another provider. */
export const sameFrom = (model: Model, provider: string, models: Model[]): Model | null => doubles(model, models).find((one) => one.provider === provider) ?? null;

/**
 * The model somebody means, or the ones it lies between. "DeepSeek V4.1 Flash" is the plain one and
 * not Fast, Free or Economy, and of several dates it is the newest.
 */
export function chooseModel(text: string, likely: Model[]): { model: Model | null; between: Model[] } {
  const said = new Set(pieces(text));
  const joined = [...said].join("");
  const known = new Set(likely.flatMap((model) => pieces(model.name)));
  const heard = (word: string) => said.has(word) || (word.length > 4 && (joined.includes(word) || [...said].some((other) => Math.abs(other.length - word.length) < 3 && off(word, other) <= Math.floor(word.length / 4))));
  const number = (word: string) => /^\d/.test(word);
  const rated = likely.map((model) => {
    const words = [...new Set(pieces(model.name))].filter((word) => word !== "v");
    const names = words.filter((word) => !number(word));
    const numbers = words.filter(number);
    // What was said and another model has, but this one lacks.
    const lacks = [...said].filter((word) => known.has(word) && word !== "v" && !words.includes(word)).length;
    const score = names.filter(heard).length * 2 - names.filter((word) => !heard(word)).reduce((sum, word) => sum + (KINDS.has(word) ? 1.5 : 0.5), 0) - lacks * 1.5 + numbers.filter((word) => said.has(word)).length;
    return { model, score, family: names.join(" "), numbers: numbers.map(Number) };
  });
  const best = Math.max(...rated.map(({ score }) => score));
  const top = rated.filter(({ score }) => score > best - 0.01);
  if (!top.length) return { model: null, between: [] };
  if (new Set(top.map(({ family }) => family)).size > 1) return { model: null, between: top.map(({ model }) => model) };
  const newer = (a: number[], b: number[]) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (b[i] ?? 0) - (a[i] ?? 0);
    return 0;
  };
  return { model: [...top].sort((a, b) => newer(a.numbers, b.numbers))[0]!.model, between: [] };
}

const BRANDS = ["gpt", "deepseek", "claude", "gemini", "glm", "kimi", "qwen", "grok", "llama", "mistral"];
/** A few models to name aloud: the newest plain one of each well-known brand. `after` is the provider that may not work now. */
export function examples(all: Model[], after?: string, usual: string[] = [], most = 4): string {
  const mine = all.filter((model) => usual.includes(model.provider));
  const models = new Set(mine.map((model) => pieces(model.name)[0])).size > 1 ? mine : all;
  const newer = (a: number[], b: number[]) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
    return 0;
  };
  const rows = models.map((model) => {
    const words = pieces(model.name);
    return { model, brand: BRANDS.findIndex((brand) => words.includes(brand)), extra: words.filter((word) => KINDS.has(word)).length, numbers: words.filter((word) => /^\d/.test(word)).map(Number) };
  });
  const best = new Map<number, (typeof rows)[number]>();
  for (const row of rows) {
    if (row.brand < 0) continue;
    const other = best.get(row.brand);
    const order = other ? newer(row.numbers, other.numbers) : 1;
    if (order > 0 || (order === 0 && row.extra < other!.extra)) best.set(row.brand, row);
  }
  const chosen = [...best.values()].sort((a, b) => Number(a.model.provider === after) - Number(b.model.provider === after) || a.brand - b.brand).map(({ model }) => model);
  return (chosen.length ? chosen : models).slice(0, most).map((model) => model.name).join(", ");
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
