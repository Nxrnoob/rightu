// Writes docs/tested.md from the latest results of the checks.   npm run tested
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const results = join(root, "test", "results");
const ORDER = ["talks", "strict", "settings", "director", "threads", "split", "passing", "instructions", "requests", "quiet"];
const sets = readdirSync(results).filter((name) => name.endsWith(".json")).map((name) => ({ name: name.slice(0, -5), ...JSON.parse(readFileSync(join(results, name), "utf8")) }));
sets.sort((a, b) => (ORDER.indexOf(a.name) + 100) % 100 - (ORDER.indexOf(b.name) + 100) % 100);
const when = (iso) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false });
const cell = (text) => String(text).replace(/\|/g, "\\|").replace(/</g, "&lt;").replace(/\n/g, "<br>").replace(/RIGHTU ([^<]*)/g, "**Rightu:** $1");
const table = (rows) => ["| Said | Should happen | Happened | |", "| --- | --- | --- | --- |", ...rows.map((row) => `| ${cell(row.said).replaceAll(" → ", "<br>→ ")} | ${cell(row.want)} | ${cell(row.got)} | ${row.ok ? "ok" : "**open**"} |`)].join("\n");
const grouped = (rows) => {
  const groups = [...new Set(rows.map((row) => row.group ?? ""))];
  return groups.map((group) => `${group ? `#### ${group}\n\n` : ""}${table(rows.filter((row) => (row.group ?? "") === group))}`).join("\n\n");
};
const anchor = (title) => title.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, "").replace(/ /g, "-");
const files = readdirSync(join(root, "test")).filter((name) => name.endsWith(".test.ts"));
const automatic = files.map((name) => ({ name: name.replace(".test.ts", ""), tests: [...readFileSync(join(root, "test", name), "utf8").matchAll(/^test\((["'`])(.*?)\1,/gm)].map((match) => match[2].replace(/^\d+\. /, "")) }));
const open = sets.flatMap((set) => set.rows.filter((row) => !row.ok));
const total = sets.reduce((sum, set) => sum + set.rows.length, 0);
const count = automatic.reduce((sum, file) => sum + file.tests.length, 0);

writeFileSync(join(root, "docs", "tested.md"), `# What was tested

Every sentence, what should happen and what did happen. This page is written by the checks themselves, with \`npm run tested\`.

- **${total} sentences and conversations** with Sarvam's real models: ${total - open.length} went as they should, ${open.length} are still open.
- **${count} automatic tests** without any model.

| Check | Right | Last run (India) |
| --- | --- | --- |
${sets.map((set) => `| [${set.title}](#${anchor(set.title)}) | ${set.rows.filter((row) => row.ok).length} of ${set.rows.length} | ${when(set.at)} |`).join("\n")}

A model decides part of this, so a sentence can go differently another time.

## Still open

${open.length ? table(open) : "Nothing."}

${readFileSync(join(results, "notes.md"), "utf8").trim()}

## Every sentence

${sets.map((set) => `### ${set.title}\n\n${grouped(set.rows)}`).join("\n\n")}

## Automatic tests

${automatic.map((file) => `**${file.name}** (${file.tests.length})\n\n${file.tests.map((name) => `- ${name}`).join("\n")}`).join("\n\n")}
`);
console.log(`docs/tested.md: ${total} sentences, ${open.length} open, ${count} automatic tests`);
