// What does it hear when nobody says anything? Silence, room noise, a cough-like burst and typing.
// Then the shortest things people do say, which must still be heard.
import { existsSync } from "node:fs";
import { Hearing } from "../../src/core/hearing.ts";
import { openVoice, speak } from "../../sarvam-tests/sarvam.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");
const key = process.env.SARVAM_API_KEY ?? process.env.sarvam_key ?? "";
const RATE = 16_000;
const sound = (seconds: number, at: (t: number) => number) => {
  const pcm = Buffer.alloc(seconds * RATE * 2);
  for (let i = 0; i < seconds * RATE; i++) pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(at(i / RATE) * 32767))), i * 2);
  return pcm;
};
const noise = (size: number) => (Math.random() * 2 - 1) * size;
const SOUNDS: [string, Buffer][] = [
  ["silence", sound(1.5, () => 0)],
  ["quiet room", sound(1.5, () => noise(0.003))],
  ["noisy room", sound(1.5, () => noise(0.03))],
  ["cough", sound(1.5, (t) => (t > 0.5 && t < 0.8 ? noise(0.4) : noise(0.003)))],
  ["typing", sound(1.5, (t) => (t % 0.2 < 0.01 ? noise(0.3) : noise(0.003)))],
];
const TERMS: [string, string[]][] = [1, 2].map((run) => [`run ${run}`, ["Rightu", "OpenCode", "T3 Code", "vicious", "i3bar"]]);
const voice = await openVoice("varun_en_ads");
for (const text of ["Yes.", "Stop.", "No.", "Rightu?", "Haan.", "The second one."]) SOUNDS.push([`says "${text}"`, (await speak(voice, text)).pcm]);
voice.close();
await Promise.all(
  TERMS.map(async ([name, terms]) => {
    const hearing = new Hearing(key);
    hearing.setTerms(terms);
    await hearing.warm();
    for (const [label, pcm] of SOUNDS) {
      const words = hearing.begin();
      for (let i = 0; i < pcm.length; i += 3200) {
        hearing.audio(pcm.subarray(i, i + 3200));
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      hearing.end();
      const heard = await Promise.race([words.then((w) => JSON.stringify(w.text)), new Promise<string>((r) => setTimeout(() => r("no answer"), 6000))]).catch((e) => String(e));
      console.log(`${name} | ${label}: ${heard}`);
    }
    hearing.close();
  }),
);
process.exit(0);
