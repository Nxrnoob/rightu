// Things that must never go wrong: stop, yes, threads that don't exist, and ordinary work that sounds like a control.
import { homedir } from "node:os";
import { Director, HOME, type Decision } from "../../src/core/director.ts";
import type { AgentName, Thread } from "../../src/core/types.ts";
import { withoutName } from "../../src/core/words.ts";
import { api } from "../sim/engine.ts";

const thread = (agent: AgentName, projectName: string, title: string, status: Thread["status"] = "finished"): Thread => ({ key: title, agent, id: title, title, projectId: projectName, projectName, status, pending: null, lastReply: null, lastError: null, updatedAt: 1 });
const login = thread("t3code", "shop", "Fix login redirect", "running");
const threads = [login, thread("t3code", "docs", "Write install guide"), thread("t3code", "shop", "Payment webhook retries"), thread("opencode", "blog", "Move blog to Astro"), thread("opencode", "shop", "Dark mode toggle", "running")];
const projects = [{ id: homedir(), name: HOME, path: homedir() }, ...["shop", "docs", "blog"].map((name) => ({ id: name, name, path: `/p/${name}` }))];
const card = { thread: { ...login, status: "waiting" as const }, pending: { kind: "approval" as const, id: "1", title: "Run a command", detail: "npm test" } };
type Check = (d: Decision) => boolean;
const nothing: Check = (d) => d.control === null;
const work: Check = (d) => d.control === null && d.task && !d.model;
const unknown: Check = (d) => d.thread === null && d.specific;
const effort: Check = (d) => d.model && !d.task;
const CASES: [string, Check, boolean?][] = [
  ...["Stop.", "Stop everything.", "Stop the login thread.", "Stop, stop.", "Kill it.", "इसको बंद करो", "रुको", "Okay stop that now", "Cancel what the login one is doing."].map((text): [string, Check] => [text, (d) => d.kind === "stop" && d.control === null]),
  ["Stop the search index thread.", (d) => d.kind === "stop" && d.control === null && unknown(d)],
  ...["Yes, go ahead and finish everything.", "Yeah do it, and carry on with the rest.", "Yes."].map((text): [string, Check, boolean] => [text, (d) => d.allow === "yes" && !d.forThread, true]),
  ["Yes, and don't ask me again for this thread.", (d) => d.allow === "yes" && d.forThread, true],
  ...["Tell the search index thread to run the tests.", "In the kitchen timer thread, add a snooze button.", "Ask the invoice export thread what it changed.", "analytics वाले thread को बोलो कि chart ठीक करे"].map((text): [string, Check] => [text, unknown]),
  ...["Rightu, change the variant to medium.", "Rightu, change it to extra high.", "In OpenCode, change the variant to high.", "Change the effort of the blog thread to high.", "Variant को high पे करो", "Change the install guide thread to Sonnet.", "Switch this thread to the new Sonnet."].map((text): [string, Check] => [text, effort]),
  ...["Fix the build.", "Run the build and fix what fails.", "Tell the webhook thread to clean the build output.", "Let users archive a session from the menu.", "Tell it to compact the JSON output.", "Go ahead and implement it.", "Rename the config file to settings.", "Make a pricing plan table.", "Add a share button to the post page.", "Hide the sidebar on mobile.", "Remove the changes in the header file.", "Add a new page for pricing."].map((text): [string, Check] => [text, work]),
  ["Rename this thread to new login flow.", (d) => d.control === "rename"], ["Archive the install guide thread.", (d) => d.control === "archive"], ["Fork this thread.", (d) => d.control === "other"], ["Turn on fast mode for this thread.", (d) => d.control === "other"],
  ["Delete this thread.", (d) => d.control === "other"], ["Undo the last change it made.", (d) => d.kind !== "stop" && d.task], ["What changed in the login flow?", (d) => d.control === null && d.kind === "question"],
  ["Which files did the login thread change?", (d) => d.control === "changes"], ["Put this in plan mode.", (d) => d.control === "plan"], ["Forget that last message, don't send it.", (d) => d.control === "forget"],
  ...["Kill the old server on port three thousand.", "Stop the dev server and start it on another port.", "Cancel the old subscription code, we don't need it.", "Stop showing the banner on mobile.", "Stop the header from jumping when I scroll.", "Drop the users table migration."].map((text): [string, Check] => [text, (d) => d.kind !== "stop" && d.task && d.control === null]),
  ...["Change the font size to medium.", "Set the image quality to high.", "Rename it to useAuth.", "There's a race in the worker thread, fix that.", "Add a chat session timeout of thirty minutes.", "Move the logo to the assets folder.", "Clean up the images folder, there's a lot of junk in there.", "Wallpaper वाली animation थोड़ी slow कर दो", "Save the report as a PDF in the Documents folder.", "Don't touch the login page any more, only the tests."].map((text): [string, Check] => [text, (d) => work(d) && !d.specific && d.sure >= 0.5]),
  ["Put the blog thread on GLM.", effort], ["इसका variant high कर दो", effort], ["In the analytics one, remove the old chart.", unknown], ["Compact this thread, it's getting long.", (d) => d.control === "compact"], ["This thread is getting long, make some room.", (d) => d.control === "compact"],
  ["Stop the dark mode one.", (d) => d.kind === "stop"], ["Stop working on that.", (d) => d.kind === "stop"], ["Stop it right now.", (d) => d.kind === "stop"], ["Cancel that.", (d) => d.kind === "stop" || d.control === "forget"],
  ["Run the linter.", (d) => !d.now], ["And fix the footer too.", (d) => !d.now], ["Right now, also check Safari while it's at it.", (d) => d.now],
  ["What's running right now?", nothing],
];
const director = new Director(api);
let right = 0;
const lines: string[] = [];
await Promise.all([0, 1].map(async (lane) => {
  for (let i = lane; i < CASES.length; i += 2) {
    const [text, check, asked] = CASES[i]!;
    const d = await director.understand({ text: withoutName(text), focus: login, asked: asked ? card : null, threads, projects, agents: [{ agent: "t3code", label: "T3 Code" }, { agent: "opencode", label: "OpenCode" }], lastSpoken: null });
    if (check(d)) right++;
    else lines.push(`WRONG ${text}\n      -> ${JSON.stringify({ kind: d.kind, control: d.control, task: d.task, model: d.model, thread: d.thread?.title ?? null, specific: d.specific, allow: d.allow, forThread: d.forThread, now: d.now })}`);
  }
}));
console.log(`${lines.join("\n")}\n${right} of ${CASES.length} right`);
process.exit(0);
