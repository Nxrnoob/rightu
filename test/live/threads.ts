// Many threads, and the one that was named is old. Is it found, and is it asked about if not?
// The sentences are the ones a user really said, with the mistakes of speech recognition.
import { save, type Row } from "./report.ts";
import { candidates, Director } from "../../src/core/director.ts";
import type { AgentName, Thread } from "../../src/core/types.ts";
import { api } from "../sim/engine.ts";

const thread = (agent: AgentName, projectName: string, title: string, age: number): Thread => ({ key: `${agent}:${title}:${age}`, agent, id: `${title}:${age}`, title, projectId: projectName, projectName, status: "finished", pending: null, lastReply: null, lastError: null, updatedAt: Date.now() - age * 60_000 });
const wrong = thread("t3code", "vicious", "Query i3 bar media session last update", 5);
const simulation = thread("opencode", "tmp", "rightu simulation", 3);
const threads = [
  simulation, wrong,
  ...["Vicious Features", "Laptop free disk space check", "Finding the IP address", "Review Gemini lane logic", "Growth urgency test", "Vicious review data safety", "Call recording on Pixel OS", "Extract other harnesses"].flatMap((title, i) => [0, 1, 2, 3, 4, 5].map((n) => thread("t3code", ["vicious", "sidekick", "lazy-log"][n % 3]!, n ? `${title} ${n}` : title, 10 + i * 6 + n))),
  thread("opencode", "i3", "Dynamic i3bar media module", 600),
  thread("opencode", "downloads", "Downloading audio from X", 700),
  thread("t3code", "prompt-analysis", "Collect prompts across projects", 6000),
];
const projects = [...new Set(threads.map((t) => t.projectName))].map((name) => ({ id: name, name, path: `/p/${name}` }));
const run = "In the T3 code and the prompt analysis thread, I want you to run the catch-up skill in it.";
const slow = "Ask the dynamic i3 media so that thread in the open code to make the wallpaper switching animation a little slow because right now it is very fast.";
const CASES: { text: string; want: string | null; last?: { text: string; thread: Thread }; focus: Thread | null; moved?: boolean; specific?: boolean }[] = [
  { text: slow, want: "Dynamic i3bar media module", focus: null },
  { text: "Yeah, I I want you to ask the dynamic I3 bar that thread in the open code.", want: "Dynamic i3bar media module", focus: simulation },
  { text: "No, not there. In the dynamic i3 bar thread.", want: "Dynamic i3bar media module", focus: simulation, last: { text: slow, thread: simulation }, moved: true },
  { text: run, want: "Collect prompts across projects", focus: simulation },
  { text: "No, I didn't want you to run it in a query I3 code session. In T3 code, there is already a thread called prompt analysis. I want you to collect prompt across project, that is the name of the analysis. I want you to run it there. Stop it here and then run it.", want: "Collect prompts across projects", focus: wrong, last: { text: run, thread: wrong }, moved: true },
  { text: "There. Find the thread called collect prompt across projects and then run the prompt there.", want: "Collect prompts across projects", focus: wrong },
  { text: "In the kitchen timer thread, add a snooze button.", want: null, focus: wrong, specific: true },
  { text: "Fix the login bug in vicious and add a test for it.", want: null, focus: null, specific: false },
  { text: "Make a new page that shows the battery level.", want: null, focus: wrong, specific: false },
  { text: "blog में dark mode add करो", want: null, focus: wrong, specific: false },
  { text: "login page पे Google sign in add करो", want: null, focus: null, specific: false },
  { text: "Okay, stop the thread.", want: null, focus: simulation, last: { text: slow, thread: simulation }, moved: false, specific: false },
  { text: "Also make it work on battery.", want: null, focus: wrong, last: { text: run, thread: wrong }, moved: false, specific: false },
  { text: "No, not like that. Use the built-in timer instead.", want: null, focus: wrong, last: { text: "add a timer to the bar", thread: wrong }, moved: false, specific: false },
];
const director = new Director(api);
let right = 0;
const rows: Row[] = [];
const lines = await Promise.all(CASES.map(async (c) => {
  const d = await director.understand({ text: c.text, focus: c.focus, asked: null, threads, projects, agents: [{ agent: "t3code", label: "T3 Code" }, { agent: "opencode", label: "OpenCode" }], lastSpoken: null, ...(c.last && { lastOrder: c.last }) });
  const got = c.moved ? d.moveTo?.thread : d.thread;
  // The current thread may be named or not. Both lead to it.
  const place = (got?.title ?? null) === c.want || (c.want === null && got === c.focus);
  const ok = place && (c.moved === undefined || Boolean(d.moveTo) === c.moved) && (c.specific === undefined || d.specific === c.specific);
  rows.push({ said: c.text, want: c.moved ? `Moves the last order to "${c.want}"` : c.want ? `The thread "${c.want}"` : c.specific ? "There is no such thread, so it asks" : "No other thread than the current one", got: got ? `"${got.title}"` : "no thread", ok });
  if (ok) right++;
  return `${ok ? "ok   " : "WRONG"} ${c.text.slice(0, 70)}\n      -> ${got?.title ?? "none"} | ${d.kind} | names one: ${d.specific} | moved: ${d.moveTo ? (d.moveTo.thread?.title ?? "unclear") : "no"} | maybe: ${d.maybe.map((t) => t.title).join(", ")}`;
}));
save("threads", "Finding old threads among 53", rows);
console.log(`${threads.length} threads, ${candidates(run, threads).length} offered\n${lines.join("\n")}\n${right} of ${CASES.length} right`);
process.exit(0);
