// Two orders in one sentence: are they cut in the right place, using only the user's own words?
import { save, type Row } from "./report.ts";
import { Director } from "../../src/core/director.ts";
import { api } from "../sim/engine.ts";

const director = new Director(api);
const CASES: [string, number][] = [
  ["Make the HTML look good, use any UI skills that we have in the system. So I ask the thread to do it and then in the open code I want you to run a open a new thread and then ask it to check the storage of this laptop remaining.", 2],
  ["in shop app, make the search trim spaces, and in vicious change the log level to info", 2],
  ["shop-app में tests चला दो और blog में RSS feed add करो", 2],
  ["Okay, leave those two chart posts for now. Actually, on the media thing, tell it to show the song title only when something is playing.", 2],
  ["Stop the login one, and tell server hardening to turn on basic auth.", 2],
  ["Fix the login bug, then run the tests and tell me what fails.", 1],
  ["Add a dark mode toggle, make it remember the choice, and write a test.", 1],
  ["Set the rate limit to 80 and leave the port alone.", 1],
  ["ignore those two checkout tests since they were already broken. And going back to that blog move, get it to set up the RSS feed now", 2],
];
const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim().split(" ");
let right = 0;
const rows: Row[] = [];
const lines = await Promise.all(
  CASES.map(async ([text, want]) => {
    const parts = await director.split(text);
    const own = new Set(letters(text));
    const invented = parts.flatMap(letters).filter((word) => !own.has(word));
    const ok = parts.length === want && !invented.length;
    rows.push({ said: text, want: want === 1 ? "One order" : `${want} orders, in the user's own words`, got: parts.join(" | "), ok });
    if (ok) right++;
    return `${ok ? "ok   " : "WRONG"} ${parts.join("  |  ")}${invented.length ? `  invented: ${invented.join(", ")}` : ""}`;
  }),
);
save("split", "Two orders in one sentence", rows);
console.log(`${lines.join("\n")}\n${right} of ${CASES.length} right`);
process.exit(0);
