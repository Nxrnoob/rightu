// Speaks lines with Rightu's voice, listens to them with Rightu's ears, and checks cutting in.
import { existsSync } from "node:fs";
import { Ears } from "../../src/core/sarvam/ears.ts";
import { Voice } from "../../src/core/sarvam/voice.ts";
import { toMicSound } from "./sound.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const key = process.env.SARVAM_API_KEY ?? process.env.sarvam_key ?? "";
const voice = new Voice({ key, language: "hi-IN", speaker: process.argv[2] ?? "simran_enhi_companion", pace: 1.05 });
const ears = new Ears({ key, language: "hi-IN" });
ears.setTerms(["kubectl", "useAuth", "pnpm", "OAuth"]);
await Promise.all([voice.warm(), ears.warm()]);

for (const text of ["ठीक है, शुरू कर रहा हूँ।", "Login page बन गया है, सारे 52 tests pass हैं।", "On it.", "useAuth hook में एक bug था, fix कर दिया।"]) {
  const from = performance.now();
  let first = 0;
  let seconds = 0;
  const parts: Uint8Array[] = [];
  await voice.say(text, (mp3, length) => ((first ||= performance.now() - from), (seconds += length), parts.push(mp3)));
  const words = ears.begin();
  const sound = toMicSound(parts);
  for (let i = 0; i < sound.length; i += 3200) ears.audio(sound.slice(i, i + 3200));
  const ended = performance.now();
  ears.end();
  console.log(`said  ${text}\nheard ${(await words).text}\n      first sound ${Math.round(first)} ms, ${seconds.toFixed(1)} s long, words back in ${Math.round(performance.now() - ended)} ms`);
}

// Cutting in: nothing may arrive after hush, and the next line must still work.
let late = 0;
let hushed = false;
const long = voice.say("यह एक लंबा वाक्य है जो बीच में रुक जाना चाहिए, क्योंकि user ने बोलना शुरू कर दिया है और उसे सुनना ज़्यादा ज़रूरी है।", () => hushed && late++);
await new Promise((resolve) => setTimeout(resolve, 350));
voice.hush();
hushed = true;
await long;
const again = performance.now();
let sound = 0;
await voice.say("रोक दिया।", () => (sound ||= performance.now() - again));
console.log(`cut in: ${late} pieces after hush, next line starts in ${Math.round(sound)} ms`);
voice.close();
ears.close();
