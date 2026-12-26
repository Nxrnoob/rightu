// Every live check writes down what was said, what should happen and what happened.
// `npm run tested` turns these files into docs/tested.md.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface Row {
  group?: string;
  said: string;
  want: string;
  got: string;
  ok: boolean;
}

const folder = join(dirname(fileURLToPath(import.meta.url)), "..", "results");

/** With `keep`, results of the same sentences are replaced and all others stay, for checks that run in parts. */
export function save(name: string, title: string, rows: Row[], keep = false): void {
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${name}.json`);
  const key = (row: Row) => `${row.group ?? ""}|${row.said}`;
  const fresh = new Set(rows.map(key));
  const old = keep && existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as { rows: Row[] }).rows.filter((row) => !fresh.has(key(row))) : [];
  writeFileSync(file, `${JSON.stringify({ title, at: new Date().toISOString(), rows: [...old, ...rows] }, null, 1)}\n`);
}
