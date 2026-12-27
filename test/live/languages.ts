// Speaks in every language Rightu supports and listens back with the same settings.
import { existsSync } from "node:fs";
import { LANGUAGES } from "../../src/core/languages.ts";
import { Ears } from "../../src/core/sarvam/ears.ts";
import { Voice } from "../../src/core/sarvam/voice.ts";
import { toMicSound } from "./sound.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const key = process.env.SARVAM_API_KEY ?? process.env.sarvam_key ?? "";

const results = await Promise.all(
  LANGUAGES.map(async (language) => {
    const voice = new Voice({ key, language: language.code, speaker: language.voice, pace: 1.05 });
    const ears = new Ears({ key, language: language.code });
    const out = [language.name];
    for (const text of [language.example, language.lines.approvalAgain, "Stop the login task and run the tests."]) {
      const parts: Uint8Array[] = [];
      await voice.say(text, (mp3) => parts.push(mp3));
      const words = ears.begin();
      const sound = toMicSound(parts);
      for (let i = 0; i < sound.length; i += 3200) {
        ears.audio(sound.slice(i, i + 3200));
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      ears.end();
      out.push(`  said  ${text}\n  heard ${(await words).text}`);
    }
    voice.close();
    ears.close();
    return out.join("\n");
  }),
);
console.log(results.join("\n"));
process.exit(0);
