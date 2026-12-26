// Which listening setting shows people's words as they said them: English in English, Hinglish mixed?
//   node test/live/hearing.ts
import { existsSync } from "node:fs";
import { openSocket } from "../../src/core/sarvam/ears.ts";
import { openVoice, speak } from "../../sarvam-tests/sarvam.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");
const key = process.env.SARVAM_API_KEY ?? process.env.sarvam_key ?? "";
const SAID: [string, "en" | "mix", string[]][] = [
  ["Ask the dynamic i3bar media session in OpenCode for the last update it did.", "en", ["opencode", "last update"]],
  ["What's the status of the server config in the vicious project?", "en", ["status", "server config"]],
  ["Yes, go ahead.", "en", ["yes", "go ahead"]],
  ["Stop.", "en", ["stop"]],
  ["Add the first and the third option.", "en", ["first", "third"]],
  ["Start a new thread and fix the login bug, then run the tests.", "en", ["login bug", "tests"]],
  ["ओके, वन और टू ऐड करो।", "mix", ["और|aur"]],
  ["login page पे Google sign in add करो", "mix", ["login page", "google"]],
  ["हाँ, कर दो।", "mix", ["हाँ|हां|haan|han", "कर दो|kar do"]],
  ["रुको, बंद करो।", "mix", ["रुको|ruko", "बंद|band"]],
  ["server config का status क्या है?", "mix", ["server config", "status", "क्या|kya"]],
  ["नहीं, पहला वाला नहीं, दूसरा वाला।", "mix", ["दूसरा|dusra|doosra"]],
];
const pcm = new Map<string, Buffer>();
await Promise.all((["en", "mix"] as const).map(async (kind) => {
  const voice = await openVoice(kind === "en" ? "varun_en_ads" : "kabir_hi_conversational");
  for (const [text, k] of SAID) if (k === kind) pcm.set(text, (await speak(voice, text)).pcm);
  voice.close();
}));
const hindi = /[\u0900-\u097F]/;

async function run(name: string, params: Record<string, string>): Promise<string> {
  const query = new URLSearchParams({ model: "saaras:v4", mode: "codemix", stream_type: "fast", endpointing: "manual", encoding: "linear16", sample_rate: "16000", ...params });
  const ws = openSocket(`wss://api.sarvam.ai/speech-to-text-realtime/ws?${query}`, key);
  let partials: string[] = [];
  let final: ((text: string) => void) | null = null;
  await new Promise<void>((resolve, reject) => {
    ws.onmessage = (event) => {
      const m = JSON.parse(String(event.data)) as { event: string; text?: string; message?: string; language?: string };
      if (m.event === "session.begin") resolve();
      else if (m.event === "transcript.partial" && m.text) partials.push(m.text);
      else if (m.event === "transcript.final") final?.(m.text ?? "");
      else if (m.event === "error") reject(new Error(m.message));
    };
    ws.onclose = () => reject(new Error("closed"));
  });
  let right = 0;
  let englishClean = 0;
  let partialClean = 0;
  const lines: string[] = [];
  for (const [text, kind, want] of SAID) {
    partials = [];
    const words = new Promise<string>((resolve) => (final = resolve));
    ws.send('{"event":"speech_start"}');
    const sound = pcm.get(text)!;
    for (let i = 0; i < sound.length; i += 3200) {
      ws.send(JSON.stringify({ event: "audio_input", audio: sound.subarray(i, i + 3200).toString("base64") }));
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    ws.send('{"event":"speech_end"}');
    const heard = await words;
    const ok = want.every((part) => part.split("|").some((form) => heard.toLowerCase().includes(form)));
    if (ok) right++;
    if (kind === "en" && !hindi.test(heard)) englishClean++;
    if (kind === "en" && !partials.some((p) => hindi.test(p))) partialClean++;
    lines.push(`  ${ok ? "ok   " : "WRONG"} ${heard}${partials.length ? `   [while talking: ${partials.at(-1)}]` : ""}`);
  }
  ws.close();
  return `${name}: ${right} of ${SAID.length} right, English shown in English ${englishClean} of 6, also while talking ${partialClean} of 6\n${lines.join("\n")}`;
}
const results = await Promise.all([
  run("Hindi (now)", { language_code: "hi-IN" }),
  run("auto", { language_code: "auto" }),
  run("auto with a hint", { language_code: "auto", prompt: "An Indian developer speaking English or Hinglish. Hindi words such as और, हाँ, नहीं, करो are common." }),
  run("English", { language_code: "en-IN" }),
]);
console.log(results.join("\n\n"));
process.exit(0);
