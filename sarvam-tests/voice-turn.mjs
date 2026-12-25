// Runs one full voice turn against the Sarvam APIs and times each step.
//   node sarvam-tests/voice-turn.mjs [runs] [language]
import { mkdirSync, writeFileSync } from "node:fs";
import { RATE, chat, listen, median, ms, openEars, openVoice, prism, speak } from "./sarvam.mjs";

const RUNS = Number(process.argv[2] ?? 3);
const LANGUAGE = process.argv[3] ?? "hi-IN";
const OUT = new URL("raw/", import.meta.url);

// The question an agent asked, and what the user says back.
const QUESTION = "Which login options would you like to add?";
const OPTIONS = ["Google OAuth", "Phone OTP", "Email Link"];
const TURNS = [
  { say: "ओके, वन और टू ऐड करो।", expect: ["Google OAuth", "Phone OTP"] },
  { say: "सिर्फ phone OTP रखो, बाकी अभी नहीं।", expect: ["Phone OTP"] },
  { say: "Add Google and the email link, skip the phone one.", expect: ["Google OAuth", "Email Link"] },
];

async function decide(heard) {
  const { answers, ms } = await prism(
    { agent_question: QUESTION, options: OPTIONS.map((o, i) => `${i + 1}. ${o}`), user_reply: heard },
    Object.fromEntries(OPTIONS.map((o, i) => [
      `option_${i + 1}`,
      { type: "noul", instructions: `Does the user want option ${i + 1}, "${o}", to be selected?` },
    ])),
  );
  const scores = OPTIONS.map((_, i) => answers[`option_${i + 1}`].noul);
  return { picked: OPTIONS.filter((_, i) => scores[i] > 0.5), scores, ms };
}

const reply = (heard) =>
  chat(
    "You are Rightu, a voice assistant that passes the user's answers to their coding agent. " +
    "Talk straight to the user as 'you' (आप). Confirm what they picked in one short spoken sentence, in the language they used. " +
    "Write Hindi words in Devanagari and English words in Latin letters. No lists, no symbols.\n" +
    `The agent asked: ${QUESTION}\nOptions: ${OPTIONS.map((o, i) => `${i + 1}. ${o}`).join(", ")}`,
    heard,
  );

// Milliseconds of near silence before the voice is audible.
function silence(pcm) {
  for (let i = 0; i + 1 < pcm.length; i += 2) if (Math.abs(pcm.readInt16LE(i)) > 500) return (i / 2 / RATE) * 1000;
  return 0;
}

const user = await openVoice("kabir_hi_conversational");
for (const t of TURNS) t.pcm = (await speak(user, t.say)).pcm;
user.close();

mkdirSync(OUT, { recursive: true });
const rows = [];
for (let run = 1; run <= RUNS; run++) {
  for (const [i, turn] of TURNS.entries()) {
    const [ears, voice] = await Promise.all([openEars(LANGUAGE), openVoice("simran_hi_assistant")]);
    const heard = await listen(ears, turn.pcm);
    const [choice, answer] = await Promise.all([decide(heard.text), reply(heard.text)]);
    const spoken = await speak(voice, answer.text);
    ears.close();
    voice.close();
    const correct = JSON.stringify(choice.picked) === JSON.stringify(turn.expect);
    const row = {
      connect: Math.max(ears.connectMs, voice.connectMs), transcript: heard.at - heard.released, decision: choice.ms,
      replyFirst: answer.firstMs, reply: answer.ms, voiceFirst: spoken.firstMs, silence: silence(spoken.pcm),
      total: spoken.first - heard.released + silence(spoken.pcm), correct,
    };
    rows.push(row);
    console.log(`\n[run ${run}] said:   ${turn.say}`);
    console.log(`        heard:  ${heard.text} (${heard.language ?? LANGUAGE})`);
    console.log(`        picked: ${choice.picked.join(", ") || "none"} ${correct ? "ok" : "WRONG"} [${choice.scores.map((s) => s.toFixed(2))}]`);
    console.log(`        reply:  ${answer.text}`);
    console.log(`        transcript ${ms(row.transcript)}, decision ${ms(row.decision)}, reply ${ms(row.replyFirst)}/${ms(row.reply)}, voice ${ms(row.voiceFirst)} + ${ms(row.silence)} silence, total ${ms(row.total)}`);
    writeFileSync(new URL(`turn-${i + 1}-in.pcm`, OUT), turn.pcm);
    writeFileSync(new URL(`turn-${i + 1}-out.pcm`, OUT), spoken.pcm);
  }
}

console.log(`\nMedian of ${rows.length} turns (slowest in brackets)`);
for (const k of ["connect", "transcript", "decision", "replyFirst", "reply", "voiceFirst", "silence", "total"])
  console.log(`  ${k.padEnd(11)} ${ms(median(rows.map((r) => r[k])))} (${ms(Math.max(...rows.map((r) => r[k])))})`);
console.log(`  answers right: ${rows.filter((r) => r.correct).length} of ${rows.length}`);
process.exit(0);
