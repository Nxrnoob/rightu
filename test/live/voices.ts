// Lets every voice speak, listens back to it, and saves the sound.
//   node test/live/voices.ts <folder> [part of a voice's name, or "0/2" for the first half]
// What it finds goes to results.jsonl in the folder. Voices that are in there are not done again.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Ears } from "../../src/core/sarvam/ears.ts";
import { Voice } from "../../src/core/sarvam/voice.ts";
import { LANGUAGES } from "../../src/core/languages.ts";
import { voicesFor } from "../../src/core/voices.ts";
import { toMicSound } from "./sound.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const key = process.env.SARVAM_API_KEY ?? process.env.sarvam_key ?? "";
const [folder = "voices", only = ""] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });

/** What a voice has to say. Hindi and English share their voices, so those say both. */
const LINES: Record<string, string> = Object.fromEntries(LANGUAGES.map(({ code, example }) => [code, example]));
const jobs = [...new Set(LANGUAGES.flatMap(({ code }) => voicesFor(code).map(({ speaker }) => `${speaker} ${code}`)))];
const [part, parts] = /^\d+\/\d+$/.test(only) ? only.split("/").map(Number) : [];
const file = join(folder, "results.jsonl");
const done = new Set((existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : []).filter(Boolean).map((line) => JSON.parse(line)).map(({ speaker, code }) => `${speaker} ${code}`));
const mine = jobs.filter((job, i) => (parts ? i % parts === part : job.includes(only)) && !done.has(job));

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu, "").split(/\s+/).filter(Boolean);
/** How many of the words came back. */
const kept = (said: string, heard: string) => {
  const words = plain(heard);
  const all = plain(said);
  return all.filter((word) => words.includes(word)).length / all.length;
};

// Sarvam counts how often a connection is opened, for the whole account. So each language has one that stays open.
const lines = new Map<string, { voice: Voice; ears: Ears }>();
const lineFor = (code: string) => {
  const line = lines.get(code) ?? { voice: new Voice({ key, language: code, speaker: LANGUAGES.find((language) => language.code === code)!.voice, pace: 1.05 }), ears: new Ears({ key, language: code }) };
  lines.set(code, line);
  return line;
};

for (const job of mine) {
  const [speaker = "", code = ""] = job.split(" ");
  const text = LINES[code]!;
  const { voice, ears } = lineFor(code);
  try {
    await Promise.all([voice.warm(), ears.warm()]);
    voice.speakAs(speaker, code);
    const from = performance.now();
    let first = 0;
    let seconds = 0;
    const sound: Uint8Array[] = [];
    await voice.say(text, (mp3, length) => ((first ||= performance.now() - from), (seconds += length), sound.push(mp3)));
    writeFileSync(join(folder, `${speaker}.${code}.mp3`), Buffer.concat(sound));
    const words = ears.begin();
    const pcm = toMicSound(sound);
    for (let i = 0; i < pcm.length; i += 3200) ears.audio(pcm.slice(i, i + 3200));
    ears.end();
    const heard = (await words).text;
    appendFileSync(file, `${JSON.stringify({ speaker, code, first: Math.round(first), seconds: Number(seconds.toFixed(2)), kept: Number(kept(text, heard).toFixed(2)), heard })}\n`);
  } catch (error) {
    console.log(`${job}: ${(error as Error).message}`);
    lines.delete(code);
    (voice.close(), ears.close());
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}
console.log(`${mine.length} tried`);
process.exit(0);
