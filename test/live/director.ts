// Runs the director against Sarvam's real models with made-up threads. Needs SARVAM_API_KEY in .env.
import { save, type Row } from "./report.ts";
import { existsSync } from "node:fs";
import { Director, type Announcement, type Heard } from "../../src/core/director.ts";
import { SarvamApi } from "../../src/core/sarvam/api.ts";
import type { Pending, Question, Thread } from "../../src/core/types.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const director = new Director(new SarvamApi(process.env.SARVAM_API_KEY ?? process.env.sarvam_key ?? ""));

const thread = (id: string, title: string, projectName: string, status: Thread["status"], more: Partial<Thread> = {}): Thread => ({
  key: `t3code:${id}`, agent: "t3code", id, title, projectId: projectName, projectName, status, pending: null, lastReply: null, lastError: null, updatedAt: Date.now() - 120_000, ...more,
});
const approval: Pending = { kind: "approval", id: "a", title: "Run a command", detail: "rm -rf build && pnpm build" };
const login: Question = { id: "q", text: "Which login options would you like to add?", multiple: true, options: [{ label: "Google OAuth" }, { label: "Phone OTP" }, { label: "Email Link" }] };
const db: Question = { id: "d", text: "Which database should I use?", multiple: false, options: [{ label: "Postgres" }, { label: "SQLite" }] };
const threads = [
  thread("1", "Fix flaky login test", "shop-app", "running"),
  thread("2", "Add dark mode", "shop-app", "finished", { lastReply: "Added a ThemeProvider, a toggle in the header and 14 updated components. All 52 tests pass. Two snapshot files were regenerated." }),
  thread("3", "Speed up search API", "backend", "running"),
];
const projects = [{ id: "shop-app", name: "shop-app", path: "/w/shop-app" }, { id: "backend", name: "backend", path: "/w/backend" }, { id: "blog", name: "blog", path: "/w/blog" }];
const base: Omit<Heard, "text"> = { focus: threads[0]!, asked: null, threads, projects, agents: [{ agent: "t3code", label: "T3 Code" }, { agent: "opencode", label: "OpenCode" }], lastSpoken: null };
const askA = { thread: threads[0]!, pending: approval };
const ask = (question: Question) => ({ thread: threads[0]!, pending: { kind: "question", id: "q", questions: [question] } as Pending, question });

type Want = Partial<{ kind: string; thread: string; project: string; agent: string; allow: string; picked: string[]; own: boolean; to: boolean; all: boolean }>;
const cases: [string, Want, Partial<Heard>?][] = [
  ["login page पे Google sign in add करो", { kind: "new_task" }],
  ["blog project में एक नया thread खोलो और RSS feed add करो", { kind: "new_task", project: "blog" }],
  ["OpenCode में README update करने का task शुरू करो", { kind: "new_task", agent: "opencode" }],
  ["dark mode वाले में mobile भी check कर लेना", { kind: "follow_up", thread: "Add dark mode" }],
  ["Also run the linter when you're done.", { kind: "follow_up" }],
  ["नहीं ऐसे नहीं, timeout मत बढ़ाओ, mock clock use करो", { kind: "redirect" }],
  ["search वाला रोक दो", { kind: "stop", thread: "Speed up search API" }],
  ["सब रोक दो", { kind: "stop", all: true }],
  ["Stop.", { kind: "stop", all: false }],
  ["dark mode का क्या हुआ?", { kind: "status", thread: "Add dark mode" }],
  ["सब कैसा चल रहा है?", { kind: "status" }],
  ["फिर से बोलो", { kind: "repeat" }, { lastSpoken: "Dark mode बन गया है।" }],
  ["mummy, पाँच minute में आता हूँ", { kind: "talk", to: false }],
  ["हाँ कर दो", { kind: "approval", allow: "yes" }, { asked: askA }],
  ["नहीं, मत करो", { kind: "approval", allow: "no" }, { asked: askA }],
  ["रुको, इससे क्या delete होगा?", { allow: "unclear" }, { asked: askA }],
  ["हाँ और उसके बाद tests भी चला देना", { allow: "yes" }, { asked: askA }],
  ["नहीं, build folder मत हटाओ, सिर्फ dist साफ करो", { kind: "redirect" }, { asked: askA }],
  ["dark mode हो गया क्या?", { allow: "unclear" }, { asked: askA }],
  ["okay, one और two add करो", { kind: "answer", picked: ["Google OAuth", "Phone OTP"] }, { asked: ask(login) }],
  ["सारे", { kind: "answer", picked: ["Google OAuth", "Phone OTP", "Email Link"] }, { asked: ask(login) }],
  ["बस Google", { kind: "answer", picked: ["Google OAuth"] }, { asked: ask(login) }],
  ["passkey use करो", { kind: "answer", picked: [], own: true }, { asked: ask(login) }],
  ["दूसरा वाला", { kind: "answer", picked: ["SQLite"] }, { asked: ask(db) }],
  ["एक login page add करो। पहले मुझसे पूछो कि कौन से login options चाहिए: Google, phone OTP, या email link।", { kind: "new_task", allow: "unclear" }, { asked: askA, focus: threads[2]!, lastSpoken: "Search API वाला task build folder delete करना चाहता है, क्या मैं इसे allow करूँ?" }],
  ["header में एक settings button लगाओ", { kind: "new_task", allow: "unclear" }, { asked: askA, focus: threads[2]!, lastSpoken: "Search API वाला task build folder delete करना चाहता है, क्या मैं इसे allow करूँ?" }],
  ["एक test भी लिख दो इसके लिए", { kind: "follow_up" }],
  ["कौन सा better है?", { picked: [] }, { asked: ask(db) }],
  // Tamil with English, as in the README.
  ["Login page-ல Google sign in add பண்ணு", { kind: "new_task" }],
  ["OpenCode-ல README update பண்ற task ஆரம்பி", { kind: "new_task", agent: "opencode" }],
  ["One-உம் two-உம் add பண்ணு", { kind: "answer", picked: ["Google OAuth", "Phone OTP"] }, { asked: ask(login) }],
  ["ஆமா, பண்ணு", { kind: "approval", allow: "yes" }, { asked: askA }],
  ["வேண்டாம், பண்ணாத", { kind: "approval", allow: "no" }, { asked: askA }],
  ["இல்ல, அப்படி வேண்டாம், mock clock use பண்ணு", { kind: "redirect" }],
  ["அதுக்கு அப்புறம் linter-உம் run பண்ணு", { kind: "follow_up" }],
  ["நிறுத்து", { kind: "stop", all: false }],
  ["எல்லாத்தையும் நிறுத்து", { kind: "stop", all: true }],
  ["Dark mode எப்படி போகுது?", { kind: "status", thread: "Add dark mode" }],
];

const t0 = performance.now();
let right = 0;
const rows: Row[] = [];
const times: number[] = [];
const run = async ([text, want, more]: (typeof cases)[number]) => {
  const from = performance.now();
  const got = await director.understand({ ...base, ...more, text });
  times.push(performance.now() - from);
  const seen = { kind: got.kind, thread: got.thread?.title, project: got.project?.name, agent: got.agent, allow: got.allow, picked: got.picked, own: got.ownAnswer, to: got.addressed > 0.3, all: got.all } as Record<string, unknown>;
  const wrong = Object.entries(want).filter(([key, value]) => JSON.stringify(seen[key]) !== JSON.stringify(value));
  const plain = (value: object) => Object.entries(value).filter(([, one]) => one !== undefined).map(([key, one]) => `${key}: ${Array.isArray(one) ? one.join(" + ") || "none" : one}`).join(", ").replace(/_/g, " ");
  rows.push({ said: text, want: plain(want), got: wrong.length ? plain(Object.fromEntries(wrong.map(([key]) => [key, seen[key]]))) : "as expected", ok: !wrong.length });
  if (!wrong.length) right++;
  return `${wrong.length ? "WRONG" : "ok   "} ${got.kind.padEnd(9)} ${got.sure.toFixed(2)} ${text}${wrong.map(([key, value]) => `\n        ${key}: wanted ${JSON.stringify(value)}, got ${JSON.stringify(seen[key])}`).join("")}`;
};
const lines: string[] = [];
for (let i = 0; i < cases.length; i += 6) lines.push(...(await Promise.all(cases.slice(i, i + 6).map(run))));
console.log(lines.join("\n"));
save("director", "Orders and answers in Hindi, Tamil, English and a mix", rows);
times.sort((a, b) => a - b);
console.log(`\n${right} of ${cases.length} right. Decision time: ${Math.round(times[times.length >> 1]!)} ms typical, ${Math.round(times.at(-1)!)} ms slowest\n`);

const join = async (parts: AsyncIterable<string>) => {
  const from = performance.now();
  let first = 0;
  const out: string[] = [];
  for await (const part of parts) (first ||= performance.now() - from), out.push(part);
  return `${out.join(" | ")} (${Math.round(first)} ms)`;
};
const events: Announcement[] = [
  { type: "approval", thread: threads[0]!, title: approval.title, detail: approval.detail },
  { type: "approval", thread: threads[2]!, title: "Run a command", detail: "psql $DATABASE_URL -c 'DROP TABLE search_cache;'" },
  { type: "question", thread: threads[0]!, question: login },
  { type: "finished", thread: threads[1]! },
  { type: "failed", thread: { ...threads[2]!, lastError: "Rate limit reached. Try again in 20 minutes." } },
  { type: "progress", thread: threads[0]!, text: "The failure is a race: the test reads the session before the token refresh resolves. I'm updating tests/login.test.ts to await it." },
];
const spoken = await Promise.all([
  ...events.map(async (event) => `${event.type.padEnd(9)} ${await join(director.announce(event, "local"))}`),
  join(director.announce(events[3]!, "english")).then((text) => `english   ${text}`),
  join(director.reply("सब कैसा चल रहा है?", threads, threads[0]!, [], "local")).then((text) => `status    ${text}`),
  join(director.reply("What did dark mode change?", threads, threads[1]!, [], "english")).then((text) => `status    ${text}`),
  join(director.reply("इससे क्या delete होगा?", [{ ...threads[0]!, status: "waiting", pending: approval }], threads[0]!, [], "local")).then((text) => `status    ${text}`),
  director.instruction("login page पे Google sign in add करो और use auth hook में मत छेड़ना", [], ["useAuth", "LoginPage.tsx"]).then((text) => `agent     ${text}`),
  director.title("login page पे Google sign in add करो").then((text) => `title     ${text}`),
]);
console.log(spoken.join("\n"));
console.log(`\ntook ${((performance.now() - t0) / 1000).toFixed(1)} s`);
