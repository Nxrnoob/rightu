// How long can the code word list be before it gets in the way of normal words?
import { existsSync } from "node:fs";
import { pickTerms } from "../../src/core/keyterms.ts";
import { Ears } from "../../src/core/sarvam/ears.ts";
import { Director } from "../../src/core/director.ts";
import { SarvamApi } from "../../src/core/sarvam/api.ts";
import { openVoice, speak } from "../../sarvam-tests/sarvam.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");
const key = process.env.SARVAM_API_KEY ?? process.env.sarvam_key ?? "";
const project = ["useAuth", "LoginPage", "SearchBox", "ThemeProvider", "api-client", "react", "zustand", "drizzle", "checkout", "CartDrawer", "rate-limit", "useDebounce", "OrderList", "stripe", "i18n", "layout", "sidebar", "Header", "session-store", "vitest", "playwright", "zod", "tanstack", "supabase", "clerk"];
const lists: Record<string, string[]> = {
  "none": [],
  "12": ["Rightu", "T3 Code", "OpenCode", "shop-app", "useAuth", "LoginPage", "SearchBox", "ThemeProvider", "kubectl", "pnpm", "OAuth", "Prisma"],
  "25": pickTerms({ names: ["Rightu", "T3 Code", "OpenCode", "shop-app"], project, titles: [] }).slice(0, 13).concat(["kubectl", "pnpm", "OAuth", "Prisma", "Tailwind", "Vite", "Postgres", "Redis", "Docker", "webhook", "localhost", "GitHub"]),
  "50": pickTerms({ names: ["Rightu", "T3 Code", "OpenCode", "shop-app"], project, titles: [] }),
};
const plain = ["सारे 52 tests pass हैं क्या?", "हाँ, कर दो।", "नहीं, रुको, अभी मत करो।", "पहला और तीसरा वाला add करो।", "search वाला काम कहाँ तक पहुँचा?", "Stop everything.", "ठीक है, अगला task शुरू करो।", "उसके बाद एक बार tests चला देना।"];
const code: [string, string[]][] = [
  ["useAuth hook में session check add करो।", ["useAuth"]],
  ["LoginPage में OAuth button लगाओ।", ["LoginPage", "OAuth"]],
  ["Prisma schema बदलो और pnpm से install करो।", ["Prisma", "pnpm"]],
  ["CartDrawer को ThemeProvider के अंदर डालो।", ["CartDrawer", "ThemeProvider"]],
  ["useDebounce को SearchBox में use करो।", ["useDebounce", "SearchBox"]],
];

const director = new Director(new SarvamApi(key));

const voice = await openVoice("kabir_hi_conversational");
const pcm = new Map<string, Buffer>();
for (const text of [...plain, ...code.map(([text]) => text)]) pcm.set(text, (await speak(voice, text)).pcm);
voice.close();

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
const results = await Promise.all(
  Object.entries(lists).map(async ([name, terms]) => {
    const ears = new Ears({ key, language: "hi-IN" });
    ears.setTerms(terms);
    await ears.warm();
    const hear = async (text: string) => {
      const words = ears.begin();
      const sound = pcm.get(text)!;
      for (let i = 0; i < sound.length; i += 3200) {
        ears.audio(sound.subarray(i, i + 3200));
        await new Promise((resolve) => setTimeout(resolve, 100)); // the speed of a real microphone
      }
      ears.end();
      return (await words).text;
    };
    const wrong: string[] = [];
    const lines: string[] = [];
    let found = 0;
    let passedOn = 0;
    // A code word that nobody said is the harm being looked for.
    for (const text of plain.slice(0, 4)) {
      const heard = await hear(text);
      if (terms.some((term) => letters(term).length > 3 && letters(heard).includes(letters(term)) && !letters(text).includes(letters(term)))) wrong.push(`${text} -> ${heard}`);
    }
    for (const [text, words] of code) {
      const heard = await hear(text);
      const instruction = await director.instruction(heard, [], lists["50"]!);
      found += words.filter((word) => heard.includes(word)).length;
      passedOn += words.filter((word) => instruction.includes(word)).length;
      lines.push(`        ${heard}  =>  ${instruction}`);
    }
    ears.close();
    return `${name.padEnd(5)} (${terms.length} terms) heard right ${found} of 9, right in the instruction ${passedOn} of 9, normal sentences spoiled ${wrong.length} of 4${[...wrong, ...lines].map((line) => `\n${line}`).join("")}`;
  }),
);
console.log(results.join("\n"));
process.exit(0);
