// Does the written instruction hold only what was just said, and does it still understand "it"?
import { save, type Row } from "./report.ts";
import { Director } from "../../src/core/director.ts";
import { api } from "../sim/engine.ts";

const director = new Director(api);
const past = [
  { role: "user" as const, content: "What did the server hardening thread do?" },
  { role: "assistant" as const, content: "It lowered the rate limit in server config to 60 and set the log level to warn." },
  { role: "user" as const, content: "header में dark mode का button लगाओ" },
  { role: "assistant" as const, content: "On it." },
];
/** Words that must be there, and words that must not. */
const CASES: [string, string[], string[]][] = [
  ["What's the server config status? Which port is it on?", ["port"], ["dark mode", "hardening"]],
  ["login page पे Google sign in add करो", ["google", "login"], ["dark mode", "rate limit", "server"]],
  ["Add an RSS feed to the blog.", ["rss"], ["dark mode", "rate limit", "server"]],
  ["उसको left side में डाल दो", ["dark mode|button", "left"], ["rate limit"]],
  ["Make it 100 instead of 60.", ["100"], ["dark mode"]],
  ["Run the tests and tell me what fails.", ["test"], ["dark mode", "rate limit"]],
  ["और एक test भी लिख दो उसके लिए", ["test"], ["rate limit"]],
  ["Delete the old search file, but keep the tests.", ["search", "keep|not"], ["dark mode", "rate limit"]],
];
let right = 0;
const rows: Row[] = [];
const lines = await Promise.all(
  CASES.map(async ([text, want, never]) => {
    const written = await director.instruction(text, past, ["server/config.js", "ThemeToggle"]);
    const low = written.toLowerCase();
    const ok = want.every((part) => part.split("|").some((form) => low.includes(form))) && !never.some((part) => low.includes(part));
    rows.push({ said: text, want: "Only this order, and nothing from earlier", got: written, ok });
    if (ok) right++;
    return `${ok ? "ok   " : "WRONG"} ${text}\n      -> ${written}`;
  }),
);
/** First messages of new threads. Where they open and with which model must not be in them. */
const NEW: [string, { app: string; project: string }, boolean, RegExp, RegExp][] = [
  ["Alright, in the OpenCode, can you start a new thread and ask it to say the current free storage in this laptop?", { app: "OpenCode", project: "shop" }, false, /storage/i, /opencode|thread|\bask\b/i],
  ["Open a new thread in OpenCode with GLM 5.3 on high and ask it how much storage is left.", { app: "OpenCode", project: "shop" }, true, /storage/i, /opencode|thread|glm|high/i],
  ["T3 code में नया thread खोलो, sonnet use करो, और login page ठीक करो", { app: "T3 Code", project: "shop" }, true, /login/i, /t3|thread|sonnet/i],
  ["In vicious, start a fresh one and change the log level to info.", { app: "T3 Code", project: "vicious" }, false, /log level.*info/i, /vicious|fresh|t3/i],
  ["New thread in the home folder. Find the ten biggest files in Downloads.", { app: "T3 Code", project: "the home folder" }, false, /downloads/i, /thread|home folder/i],
  ["Start a new thread in the rightu project and write how to install OpenCode in the README.", { app: "T3 Code", project: "rightu" }, false, /opencode/i, /new thread|t3/i],
];
lines.push(...(await Promise.all(NEW.map(async ([text, where, saysModel, want, never]) => {
  const [written, title] = await Promise.all([director.instruction(text, past, [], undefined, saysModel, where), director.title(text)]);
  const ok = want.test(written) && !never.test(written) && !/thread|glm|sonnet/i.test(title);
  rows.push({ said: text, want: `Only the task, without where or with which model`, got: `${written} (title: ${title})`, ok });
  if (ok) right++;
  return `${ok ? "ok   " : "WRONG"} ${text}\n      -> ${written}   [${title}]`;
}))));
save("instructions", "The first message of a new thread", rows);
console.log(`${lines.join("\n")}\n${right} of ${CASES.length + NEW.length} right`);
process.exit(0);
