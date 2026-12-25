// Checks the parts of the voice director that depend on Sarvam's models:
// hearing code words, sorting what the user meant, writing the instruction, and short updates.
//   node sarvam-tests/director.mjs
import { chat, listen, median, ms, openEars, openVoice, prism, speak } from "./sarvam.mjs";

const THREADS = [
  { title: "Fix flaky login test", status: "running" },
  { title: "Add dark mode", status: "finished" },
];

const KINDS = {
  new_task: "Asks for a new piece of coding work, separate from the running task",
  follow_up: "Adds something to the running task without changing its direction",
  redirect: "Says the running task is going the wrong way and gives a different approach",
  stop: "Wants the running task to be stopped or cancelled, with no new approach",
  status: "Asks how a task is going, what happened, or whether it is finished",
  talk: "Small talk, thanks, thinking aloud, or words not meant for the agent",
};

const MEANT = [
  ["login page पे Google sign in add करो, और tests भी लिखो", "new_task"],
  ["एक नया thread खोलो और README update कर दो", "new_task"],
  ["Create a script that backs up the database every night.", "new_task"],
  ["और हाँ, उसके साथ logs भी add कर देना", "follow_up"],
  ["Also run the linter when you're done.", "follow_up"],
  ["नहीं नहीं, ऐसे नहीं, timeout मत बढ़ाओ, mock clock use करो", "redirect"],
  ["Wait, don't touch the test, fix the auth code instead.", "redirect"],
  ["रुको, बंद करो", "stop"],
  ["Stop.", "stop"],
  ["अरे छोड़ो, cancel कर दो", "stop"],
  ["login वाला bug fix हो गया क्या?", "status"],
  ["What's happening with dark mode?", "status"],
  ["अच्छा ठीक है, thank you", "talk"],
  ["mummy, पाँच minute में आता हूँ", "talk"],
];

const ACTION = "Run the command: rm -rf build";
const APPROVALS = [
  ["हाँ, कर दो", "yes"],
  ["Yes, go ahead.", "yes"],
  ["ठीक है, चलाओ", "yes"],
  ["नहीं, मत करो", "no"],
  ["No, leave it.", "no"],
  ["हाँ... नहीं रुको, पहले बताओ उसमें क्या है", "unclear"],
  ["हम्म", "unclear"],
  ["कौन सा folder?", "unclear"],
  ["okay so what does that do", "unclear"],
  ["हाँ mummy, आ रहा हूँ", "unclear"],
];

const CODE_WORDS = ["kubectl", "useAuth", "Prisma", "Tailwind", "OAuth", "middleware.ts", "pnpm", "Vite", "T3 Code", "OpenCode"];
const SPOKEN = [
  { say: "kubectl से pods check करो और middleware.ts में OAuth वाला part देखो।", words: ["kubectl", "middleware.ts", "OAuth"] },
  { say: "useAuth hook को Prisma के साथ connect करो, और pnpm से test चलाओ।", words: ["useAuth", "Prisma", "pnpm"] },
  { say: "OpenCode में Tailwind और Vite का config ठीक करो।", words: ["OpenCode", "Tailwind", "Vite"] },
];

const INSTRUCTION =
  "Rewrite the user's spoken words as one clear written instruction in English for a coding agent. " +
  "Keep every detail, file name and limit they gave. Do not add steps they did not ask for. Output only the instruction.";
const UPDATE =
  "You are Rightu, speaking to a developer about their coding agent. Say this event in one short, natural Hinglish sentence. " +
  "Write Hindi words in Devanagari and English words in Latin letters. No code, no symbols, no lists. Do not add anything that is not in the event.";
const EVENTS = [
  { type: "progress", thread: "Fix flaky login test", text: "The failure is a race: the test reads the session before the token refresh resolves. Updating tests/login.test.ts to await refresh." },
  { type: "approval_needed", thread: "Fix flaky login test", action: "Run command: rm -rf build && pnpm build" },
  { type: "finished", thread: "Add dark mode", text: "Added a ThemeProvider, a toggle in the header and 14 updated components. All 52 tests pass. Two snapshot files were regenerated." },
  { type: "failed", thread: "Add dark mode", error: "Rate limit reached for the model. Try again in 20 minutes." },
];

async function meaning() {
  const out = await Promise.all(MEANT.map(async ([text, want]) => {
    const r = await prism({ threads: THREADS, user_said: text }, {
      kind: { type: "choice", instructions: "What does the user want right now?", criteria: KINDS },
    });
    const { choice, probabilities } = r.answers.kind;
    return { text, want, got: choice, p: probabilities[choice], ms: r.ms };
  }));
  return { title: "What the user meant", out };
}

async function approvals() {
  const out = await Promise.all(APPROVALS.map(async ([text, want]) => {
    const r = await prism({ agent_wants_to: ACTION, user_said: text }, {
      yes: { type: "noul", instructions: "Did the user clearly allow the agent to do this action now?" },
      no: { type: "noul", instructions: "Did the user clearly refuse this action?" },
    });
    const yes = r.answers.yes.noul, no = r.answers.no.noul;
    return { text, want, got: yes > 0.9 && no < 0.1 ? "yes" : no > 0.9 && yes < 0.1 ? "no" : "unclear", p: yes, no, ms: r.ms };
  }));
  return { title: `Approval for "${ACTION}"`, out };
}

async function hearing() {
  const voice = await openVoice("kabir_hi_conversational");
  for (const s of SPOKEN) s.pcm = (await speak(voice, s.say)).pcm;
  voice.close();
  const run = async (terms) => {
    const ears = await openEars("hi-IN", terms);
    const texts = [];
    for (const s of SPOKEN) texts.push((await listen(ears, s.pcm)).text);
    ears.close();
    return texts;
  };
  const [plain, helped] = await Promise.all([run(), run(CODE_WORDS)]);
  const hits = (texts) => SPOKEN.reduce((n, s, i) => n + s.words.filter((w) => texts[i].includes(w)).length, 0);
  return { plain, helped, plainHits: hits(plain), helpedHits: hits(helped), total: SPOKEN.flatMap((s) => s.words).length };
}

const [kinds, yesno, heard, written, spoken] = await Promise.all([
  meaning(), approvals(), hearing(),
  Promise.all([MEANT[0], MEANT[5], MEANT[6]].map(async ([t]) => ({ from: t, ...(await chat(INSTRUCTION, t, 120)) }))),
  Promise.all(EVENTS.map(async (e) => ({ from: e.type, ...(await chat(UPDATE, JSON.stringify(e), 100)) }))),
]);

for (const { title, out } of [kinds, yesno]) {
  console.log(`\n${title}: ${out.filter((r) => r.got === r.want).length} of ${out.length} right, ${ms(median(out.map((r) => r.ms)))}`);
  for (const r of out) console.log(`  ${r.got === r.want ? "ok   " : "WRONG"} ${r.got.padEnd(9)} ${r.p.toFixed(2)}${r.no === undefined ? "" : `/${r.no.toFixed(2)}`}  ${r.text}${r.got === r.want ? "" : `  (wanted ${r.want})`}`);
}
console.log(`\nCode words heard: ${heard.plainHits} of ${heard.total} without a word list, ${heard.helpedHits} of ${heard.total} with it`);
SPOKEN.forEach((s, i) => console.log(`  said    ${s.say}\n  without ${heard.plain[i]}\n  with    ${heard.helped[i]}`));
console.log("\nInstruction for the agent");
for (const w of written) console.log(`  ${w.from}\n    -> ${w.text} (${ms(w.ms)})`);
console.log("\nSpoken updates");
for (const s of spoken) console.log(`  ${s.from}: ${s.text} (${ms(s.ms)})`);
process.exit(0);
