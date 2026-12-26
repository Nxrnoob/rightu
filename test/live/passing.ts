// Does a thread get the task itself, without "in the prompts thread in T3 Code" and the like?
//   node test/live/passing.ts [model]
import { save, type Row } from "./report.ts";
import { Director } from "../../src/core/director.ts";
import type { AgentName, Thread } from "../../src/core/types.ts";
import { api } from "../sim/engine.ts";

const thread = (agent: AgentName, projectName: string, title: string, lastReply: string | null = null): Thread => ({ key: title, agent, id: title, title, projectId: projectName, projectName, status: "finished", pending: null, lastReply, lastError: null, updatedAt: 1 });
const prompts = thread("t3code", "prompt-analysis", "Collect prompts across projects", "The extraction is done. 5,043 prompts are in all_prompts.jsonl.");
const styles = thread("opencode", "i3", "Dynamic i3bar media module", "The available transition styles are none, simple, fade, left, right, top, bottom, wave, grow, center, outer and random. The current one is wipe at angle 0 with a 1 second duration. Tell me which style you want and I'll swap it in.");
const shop = thread("t3code", "shop-app", "Fix login redirect", "The redirect now waits for the session cookie. Should I also (1) remove the old middleware or (2) keep it behind a flag?");
const docs = thread("opencode", "rightu", "Write the docs", "The README has a setup section for T3 Code.");
/** What must be there, and what must not. */
const CASES: [Thread, string, RegExp[], RegExp][] = [
  [prompts, "Can you run the catch-up skill in the prompt analysis thread in the T3 code?", [/catch.?up/i], /thread|t3|prompt analysis/i],
  [prompts, "I want you to run the catch up skill in the prompt analysis thread in the T3 code.", [/catch.?up/i], /thread|t3|prompt analysis/i],
  [styles, "Ask the same thread whether do we have any other switching styles other than one from coming from left, coming from right to left.", [/style/i, /\?/], /\bask\b|thread/i],
  [styles, "Random.", [/random/i, /style|transition|animation/i], /generate|output/i],
  [styles, "In the open code, ask the dynamic i3 power media that to increase the wallpaper switching animation longer because right now it is very quick and it is hard to see the animations.", [/wallpaper/i, /quick|fast/i], /swww|open ?code|thread|media module|\bask\b/i],
  [styles, "Go with the wave one, but make it two seconds.", [/wave/i, /two|2/i], /thread/i],
  [shop, "The second option.", [/flag/i], /remove the old/i],
  [shop, "Hey, can you tell the login thread to also cover Safari and write a test for it?", [/safari/i, /test/i], /thread|\btell\b|t3/i],
  [shop, "In shop app, login वाले thread में बोलो कि timeout 30 second कर दे, और बाकी मत छेड़ना", [/30/, /timeout/i, /not|don't|leave/i], /thread|\btell\b/i],
  [docs, "Tell the docs session to add how to connect OpenCode as well.", [/opencode/i, /connect/i], /session|\btell\b/i],
  [docs, "Ask it which file has the T3 Code setup.", [/which|what/i, /t3 code/i, /\?/], /\bask\b/i],
  [prompts, "Go to the prompts one and get me the total for each project, not just the overall number.", [/project/i, /total|number|count/i], /go to|thread|prompts one/i],
  [prompts, "Now split them into good and bad prompts and save that in a new thread file called threads.md", [/threads\.md/i, /good/i], /t3/i],
  [shop, "उसी thread से पूछो कि migration चला था क्या", [/migration/i, /\?/], /thread|\bask\b/i],
  // Written after the prompt was, and not changed since.
  [styles, "The first one.", [/none/i], /first one/i],
  [styles, "Yeah do that but only on the laptop screen, not the external monitor.", [/laptop/i, /monitor/i], /thread|random|fade|wave|wipe/i],
  [shop, "Hey Rightu, go to the T3 code and in fix login redirect, ask why the two checkout tests are failing.", [/why/i, /checkout/i, /\?/], /rightu|t3|\bask\b|thread/i],
  [shop, "Neither, just delete both of them.", [/delete|remove/i, /both|middleware/i], /thread/i],
  [shop, "login वाले को बोल दो कि commit मत करना अभी, पहले मैं देखूँगा", [/commit/i, /not|don't/i, /review|look|check|see/i], /thread|\btell\b/i],
  [docs, "Can you check with the docs one whether it mentioned Windows anywhere? If not, add a line.", [/windows/i, /add/i], /check with|docs one|thread/i],
  [docs, "Remove the word Rightu from the title and put it in the first line instead.", [/rightu/i, /title/i, /first line/i], /thread/i],
  [prompts, "Is it done yet? If it is, zip the folder and put it on the desktop.", [/zip/i, /desktop/i], /thread/i],
  [prompts, "prompts वाले में bolo ki sirf last week ke prompts chahiye", [/last week/i], /thread|\btell\b/i],
  [styles, "In the i3 bar thread run npm test, sorry, not npm test, run the syntax check.", [/syntax/i], /thread|i3 ?bar/i],
  [prompts, "Send this to the prompt analysis thread: use the deduplicated file, not the raw one.", [/dedup/i, /raw/i], /send|thread/i],
  [shop, "Do both.", [/middleware|flag/i], /^do both\.?$/i],
  [docs, "Tell it that T3 Code needs version 0.1.17 or newer, and that OpenCode has to be running first.", [/0\.1\.17/, /t3 code/i, /opencode/i], /\btell\b/i],
  [styles, "What did you change exactly, in short?", [/change/i, /\?/], /thread/i],
];
const model = process.argv[2];
const director = new Director(api);
let right = 0;
const times: number[] = [];
const lines: string[] = [];
const rows: Row[] = [];
await Promise.all([0, 1, 2, 3].map(async (lane) => {
  for (let i = lane; i < CASES.length; i += 4) {
    const [to, text, want, never] = CASES[i]!;
    const since = Date.now();
    const written = await director.instruction(text, [], ["all_prompts.jsonl", "swww", "media-toggle.sh"], to, false, undefined, model).catch((error) => `FAILED ${error}`);
    times.push(Date.now() - since);
    const ok = want.every((part) => part.test(written)) && !never.test(written);
    rows[i] = { said: text, want: `Only the task, for "${to.title}"`, got: written.replace(/\n/g, " / "), ok };
    if (ok) right++;
    lines[i] = `${ok ? "ok   " : "WRONG"} ${text.slice(0, 80)}\n      -> ${written.replace(/\n/g, " / ")}`;
  }
}));
times.sort((a, b) => a - b);
if (!model) save("passing", "What a thread is sent", rows);
console.log(`${lines.join("\n")}\n${model ?? "as in the app"}: ${right} of ${CASES.length} right, ${times[times.length >> 1]} ms typical, ${times.at(-1)} ms slowest`);
process.exit(0);
