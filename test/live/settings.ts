// Model, effort, empty threads and folders by voice. Is each one understood, and is the right model found?
import { save, type Row } from "./report.ts";
import { homedir } from "node:os";
import { Director, HOME } from "../../src/core/director.ts";
import type { Model } from "../../src/core/models.ts";
import type { AgentName, Thread } from "../../src/core/types.ts";
import { api } from "../sim/engine.ts";

const model = (id: string, name: string, efforts = ["low", "high", "max"]): Model => ({ id, name, provider: id.split("/")[0]!, efforts });
const claude = ["low", "medium", "high", "xhigh", "max"];
const LIST = [
  model("opencode-go/deepseek-v4.1-flash", "DeepSeek V4.1 Flash 1214"), model("opencode-go/deepseek-v4.1-flash-fast", "DeepSeek V4.1 Flash 1214 Fast"), model("opencode/deepseek-v4.1-flash-free", "DeepSeek V4.1 Flash 1214 Free"),
  model("hyper/deepseek-v4.1-flash-1214", "DeepSeek V4.1 Flash 1214"), model("opencode-go/deepseek-v4-pro", "DeepSeek V4 Pro"), model("opencode-go/glm-5.3", "GLM 5.3", ["high", "max"]), model("opencode-go/kimi-k3.1-pro", "Kimi K3.1 Pro", []),
  model("opencode/nemotron-3.5-lightning-free", "Nemotron 3.5 Lightning Free", []), model("claudeAgent/claude-opus-5-6", "Claude Opus 5.6", claude), model("claudeAgent/claude-opus-5-5", "Claude Opus 5.5", claude), model("claudeAgent/claude-sonnet-5-6", "Claude Sonnet 5.6", claude),
  model("claudeAgent/claude-haiku-5-5", "Claude Haiku 5.5", []), model("codex/gpt-6-luna", "GPT-6-Luna", claude), model("google/gemini-3.5-helium", "Gemini 3.5 Helium", ["low", "medium", "high"]),
];
const now = { model: "opencode-go/deepseek-v4.1-flash", effort: "xhigh" };
const thread = (agent: AgentName, projectName: string, title: string): Thread => ({ key: title, agent, id: title, title, projectId: projectName, projectName, status: "failed", pending: null, lastReply: null, lastError: null, updatedAt: 1 });
const focus = thread("opencode", "sidekick", "Check free storage space");
const threads = [focus, thread("t3code", "sidekick", "Sidekick"), thread("t3code", "vicious", "Server hardening"), thread("opencode", "blog", "Move blog to Astro")];
const projects = [...["sidekick", "vicious", "blog"].map((name) => ({ id: name, name, path: `/p/${name}` })), { id: homedir(), name: HOME, path: homedir() }];
type Want = { control?: string | null; now?: boolean; task?: boolean; model?: boolean; project?: string; kind?: string; id?: string | null; effort?: string | null };
const CASES: [string, Want][] = [
  ["Then can you change the uh variant to just high?", { model: true, task: false, id: null, effort: "high" }],
  ["Change it to extra high.", { model: true, task: false, effort: "xhigh" }],
  ["Use Opus 5.6 for the server hardening thread.", { model: true, task: false, id: "claudeAgent/claude-opus-5-6", effort: null }],
  ["Switch this to deep seek flash on max", { model: true, task: false, id: "opencode-go/deepseek-v4.1-flash", effort: "max" }],
  ["Open a new thread in OpenCode with GLM 5.3 on high and ask it how much storage is left.", { model: true, task: true, kind: "new_task", id: "opencode-go/glm-5.3", effort: "high" }],
  ["T3 code में नया thread खोलो, sonnet use करो, और login page ठीक करो", { model: true, task: true, kind: "new_task", id: "claudeAgent/claude-sonnet-5-6", effort: null }],
  ["Start a new thread in vicious with GPT Luna, medium effort, and run the tests.", { model: true, task: true, project: "vicious", id: "codex/gpt-6-luna", effort: "medium" }],
  ["Which model is this one using?", { model: true, task: false }],
  ["Can you open another thread in T3 Code?", { model: false, task: false, kind: "new_task" }],
  ["Okay, uh new thread but not in the sidekick folder. Just open it in the uh home folder of this laptop.", { model: false, task: false, kind: "new_task", project: HOME }],
  ["A new thread in a local folder.", { model: false, task: false, kind: "new_task" }],
  ["Open a new thread in blog with Opus on low.", { model: true, task: false, kind: "new_task", project: "blog", id: "claudeAgent/claude-opus-5-6", effort: "low" }],
  ["Alright, in the OpenCode, can you start a new thread and ask it to say the current free storage in this laptop?", { model: false, task: true, kind: "new_task" }],
  ["Can you ask it again to check the free storage?", { model: false, task: true }],
  ["Add a setting to the app where people can pick between Opus and Sonnet.", { model: false, task: true }],
  ["Set the log level to high in the server config.", { model: false, task: true }],
  ["Try again with the free DeepSeek one.", { model: true, id: "opencode/deepseek-v4.1-flash-free" }],
  ["Use Llama 9 for this.", { model: true, id: null }],
  ["Archive this thread, I'm done with it.", { control: "archive" }],
  ["Bring that thread back.", { control: "unarchive" }],
  ["Rename this to storage check.", { control: "rename" }],
  ["Put the blog one in plan mode.", { control: "plan" }],
  ["Okay, it can make changes now.", { control: "build" }],
  ["Which files did it change?", { control: "changes" }],
  ["Compact this thread, it's getting long.", { control: "compact" }],
  ["Forget that last message, don't send it.", { control: "forget" }],
  ["Archive the old blog posts from 2019.", { control: null, task: true }],
  ["Rename the function to getUser everywhere.", { control: null, task: true }],
  ["Make a plan page for the pricing.", { control: null, task: true }],
  ["Delete the changes in the config file.", { control: null, task: true }],
  ["What did it do last?", { control: null }],
];
const director = new Director(api);
let right = 0;
const lines: string[] = [];
const rows: Row[] = [];
const words = (want: Want) => [want.kind?.replace("_", " "), want.control ? `control: ${want.control}` : "", want.model && "about a model or effort", want.id ? `model: ${LIST.find((one) => one.id === want.id)?.name}` : want.id === null && !want.effort ? "no such model" : "", want.effort && `effort: ${want.effort}`, want.project && `in ${want.project}`, want.task === true && "with work", want.task === false && "no work to pass on", want.control === null && "nothing done to the thread itself"].filter(Boolean).join(", ");
await Promise.all([0, 1, 2, 3].map(async (lane) => {
  for (let i = lane; i < CASES.length; i += 4) {
    const [text, want] = CASES[i]!;
    const d = await director.understand({ text, focus, asked: null, threads, projects, agents: [{ agent: "t3code", label: "T3 Code" }, { agent: "opencode", label: "OpenCode" }], lastSpoken: null });
    const pick = "id" in want || "effort" in want ? await director.pick(text, LIST, now) : null;
    const wrong = [
      want.task !== undefined && d.task !== want.task && `task ${d.task}`,
      want.model !== undefined && d.model !== want.model && `model ${d.model}`,
      want.control !== undefined && d.control !== want.control && `control ${d.control}`,
      want.kind && d.kind !== want.kind && `kind ${d.kind}`,
      want.project && d.project?.name !== want.project && `project ${d.project?.name}`,
      want.id !== undefined && (pick!.model?.id ?? null) !== want.id && `picked ${pick!.model?.id} (named ${pick!.named})`,
      want.effort !== undefined && pick!.effort !== want.effort && `effort ${pick!.effort}`,
    ].filter(Boolean);
    rows[i] = { said: text, want: words(want), got: wrong.length ? wrong.join(", ") : "as expected", ok: !wrong.length };
    if (!wrong.length) right++;
    lines[i] = `${wrong.length ? "WRONG" : "ok   "} ${text}${wrong.length ? `\n      -> ${wrong.join(", ")}` : ""}`;
  }
}));
save("settings", "Models, efforts, folders and controls", rows);
console.log(`${lines.join("\n")}\n${right} of ${CASES.length} right`);
process.exit(0);
