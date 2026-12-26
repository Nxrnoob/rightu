// Small models play developers who talk to Rightu, react to what it says, and then judge it.
//   node test/sim/run.ts <outDir> <model> <persona> [turns]      model: helium | luna | deepseek
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brief, Session } from "./engine.ts";
import { PERSONAS } from "./personas.ts";
import { WORKDAY, World } from "./world.ts";

const [outDir = "", model = "helium", who = "", most = "8"] = process.argv.slice(2);
const persona = PERSONAS[who];
if (!persona) throw new Error(`Personas: ${Object.keys(PERSONAS).join(", ")}`);
mkdirSync(outDir, { recursive: true });

const COMMANDS: Record<string, (prompt: string) => [string, string[]]> = {
  helium: (prompt) => ["agy", ["--model", "gemini-helium-low", "--mode", "plan", "--sandbox", "--output-format", "text", "-p", prompt]],
  luna: (prompt) => ["codex", ["exec", "-m", "gpt-6-luna", "-c", "model_reasoning_effort=low", "--sandbox", "read-only", "--skip-git-repo-check", prompt]],
  deepseek: (prompt) => ["opencode", ["run", "--archived", "--title", "rightu simulation", "-m", "opencode-go/deepseek-v4.1-flash", prompt]],
};
const ask = (prompt: string) =>
  new Promise<string>((resolve) => {
    const [command, args] = COMMANDS[model]!(prompt);
    const child = execFile(command, args, { timeout: 60_000, cwd: tmpdir(), maxBuffer: 4_000_000 }, (_error, stdout) => resolve(stdout));
    child.stdin?.end();
  });
const json = <T>(text: string): T | null => {
  try {
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as T;
  } catch {
    return null;
  }
};

const apps = [new World("t3code", WORKDAY), new World("opencode", WORKDAY)];
const session = new Session(apps);
await Promise.all(apps.map((app) => app.connect()));
await session.quiet(1500);
session.take();

const talk: string[] = [];
const log: string[] = [];
const note = (line: string) => (log.push(line), console.log(`[${model}/${who}] ${line}`));
const setting = WORKDAY.map((entry) => `- "${entry.title}" in ${entry.project} (${entry.app === "t3code" ? "T3 Code" : "OpenCode"}), ${entry.minutesAgo} minutes ago`).join("\n");

for (let turn = 0; turn < Number(most); turn++) {
  const next = json<{ say?: string; to?: string; expect?: string }>(
    await ask(
      `You play a developer in India who uses Rightu, a voice assistant with an always-open microphone that manages their coding agents. You only hear Rightu, you are not looking at a screen.\n\nWho you are: ${persona.who}\nWhat you want today: ${persona.wants}\n\nThreads you remember:\n${setting}\n\nThe talk so far:\n${talk.join("\n") || "(nothing yet)"}\n\n` +
        `Say the next thing, the way this person really speaks: spoken words, natural, sometimes short, vague or messy. React to what Rightu just said. ${persona.habit} ` +
        `Answer with one JSON object and nothing else: {"to":"rightu" or "someone else" or "done","say":"the exact words","expect":"in one short sentence, what a good assistant should do now"}. Use "done" only when you got what you wanted or gave up.`,
    ),
  );
  if (!next?.say || next.to === "done") {
    note(next ? "(done)" : "(the model gave no usable answer)");
    break;
  }
  const from = performance.now();
  const before = apps.map((app) => app.received.length);
  note(`${next.to === "someone else" ? "ASIDE " : "SAYS  "} ${next.say}`);
  const heard = await session.say(next.say);
  // An agent may be working on it, so wait like a person would.
  if (heard.did.some((entry) => ["started", "told the thread", "asked the thread", "changed the plan", "allowed", "refused"].includes(entry.what))) {
    const later = await session.next(20_000);
    heard.did.push(...later.did);
    heard.said.push(...later.said);
  }
  log.push(`       expects: ${next.expect ?? ""}`, ...heard.did.filter((entry) => entry.what !== "said").map((entry) => `       ${brief(entry)}`));
  apps.forEach((app, i) => app.received.slice(before[i]).forEach((entry) => log.push(`       reached ${app.label} "${entry.thread}": ${entry.what} ${entry.text.slice(0, 300)}`)));
  for (const said of heard.said) note(`RIGHTU ${said}`);
  if (!heard.said.length) note("RIGHTU (silent)");
  log.push(`       (${((performance.now() - from) / 1000).toFixed(1)} s)`);
  talk.push(`${next.to === "someone else" ? "You, to someone else" : "You"}: ${next.say}`, `Rightu: ${heard.said.join(" ") || "(silence)"}`);
}
const verdict = await ask(
  `You played this developer: ${persona.who} ${persona.wants}\n\nThis was the talk with the voice assistant Rightu:\n${talk.join("\n")}\n\nBe honest and specific. In at most 120 words, as a plain list: what went wrong or was annoying, with the exact line it happened at; what worked; and a score from 1 to 10 for how much you would want to use it tomorrow.`,
);
log.push("", "VERDICT", verdict.trim());
writeFileSync(join(outDir, `${model}-${who}.txt`), `${log.join("\n")}\n`);
console.log(`[${model}/${who}] VERDICT ${verdict.trim().slice(-900)}`);
process.exit(0);
