// Two pretend coding apps that note in plain words what Rightu does to them.
import { homedir } from "node:os";
import { Emitter } from "../../src/core/emitter.ts";
import { effortName, type Model, type Use } from "../../src/core/models.ts";
import type { AgentName, Answers, Changes, Connector, ConnectorEvents, Message, Project, Thread, ThreadStatus } from "../../src/core/types.ts";

const model = (id: string, name: string, efforts: string[]): Model => ({ id, name, provider: id.split("/").at(-2)!, efforts });
const MODELS: Record<AgentName, Model[]> = {
  t3code: [model("claudeAgent/claude-opus-5-6", "Claude Opus 5.6", ["low", "medium", "high", "xhigh", "max"]), model("claudeAgent/claude-sonnet-5-6", "Claude Sonnet 5.6", ["low", "medium", "high"]), model("claudeAgent/claude-haiku-5-5", "Claude Haiku 5.5", []), model("opencode/opencode-go/deepseek-v4.1-flash", "DeepSeek V4.1 Flash 1214", ["low", "high", "max"]), model("opencode/opencode-go/deepseek-v4.1-flash-fast", "DeepSeek V4.1 Flash 1214 Fast", ["low", "high", "max"]), model("opencode/opencode/deepseek-v4.1-flash-free", "DeepSeek V4.1 Flash 1214 Free", ["low", "high", "max"]), model("opencode/hyper/deepseek-v4.1-flash-1017", "DeepSeek V4.1 Flash 1017", ["low", "high", "max"]), model("hyper/deepseek-v4.1-flash-1214", "DeepSeek V4.1 Flash 1214", ["low", "high", "max"]), model("hyper/deepseek-v4-flash", "DeepSeek V4 Flash", ["low", "high"]), model("antigravity/gemini-helium", "Gemini Helium", ["low", "medium", "high"])],
  opencode: [model("opencode/deepseek-v4.1-flash-free", "DeepSeek V4.1 Flash Free", ["low", "high", "max"]), model("opencode/glm-5.3", "GLM 5.3", ["high", "max"])],
};

export interface Start {
  project: string;
  title: string;
  reply: string;
  status?: ThreadStatus;
  minutes?: number;
}

export class FakeApp extends Emitter<ConnectorEvents> implements Connector {
  readonly agent: AgentName;
  readonly label: string;
  readonly anyFolder: boolean;
  did: string[] = [];
  threads = new Map<string, Thread>();
  /** Orders that waited have already started, so they can't be taken back. */
  started = false;
  #projects: Project[];
  #use = new Map<string, Use>();
  #next = 1;

  constructor(agent: AgentName, projects: string[], threads: Start[]) {
    super();
    this.agent = agent;
    this.label = agent === "t3code" ? "T3 Code" : "OpenCode";
    this.anyFolder = agent === "opencode";
    this.#projects = projects.map((name) => ({ id: name, name, path: name === "home" ? homedir() : `/nowhere/${name}` }));
    for (const thread of threads) this.#add(thread);
  }

  #add({ project, title, reply, status = "finished", minutes = 60 }: Start): string {
    const id = `${this.agent}-${this.#next++}`;
    const known = this.#projects.find((one) => one.id === project);
    this.threads.set(id, { key: `${this.agent}:${id}`, agent: this.agent, id, title, projectId: project, projectName: known?.name ?? project, status, pending: null, lastReply: reply || null, lastError: null, updatedAt: Date.now() - minutes * 60_000 });
    return id;
  }

  named(title: string): Thread | undefined {
    return [...this.threads.values()].find((thread) => thread.title === title);
  }

  set(id: string, change: Partial<Thread>): void {
    const thread = { ...this.threads.get(id)!, ...change, updatedAt: Date.now() };
    this.threads.set(id, thread);
    this.emit("thread", { ...thread });
  }

  #note(id: string, what: string): void {
    this.did.push(what.replace("{t}", `"${this.threads.get(id)?.title ?? id}"`));
  }

  #with(use?: Use): string {
    const found = use && MODELS[this.agent].find((one) => one.id === use.model);
    return found ? ` with ${found.name}${use.effort ? `, ${effortName(use.effort)}` : ""}` : "";
  }

  async connect(): Promise<void> {
    for (const thread of this.threads.values()) this.emit("thread", { ...thread });
    this.emit("connection", true);
  }
  close(): void {}
  projects(): Project[] {
    return this.#projects;
  }
  async addProject(name: string, path: string): Promise<Project> {
    const project = { id: path === homedir() ? "home" : path, name, path };
    this.#projects.push(project);
    return project;
  }
  async start(input: { projectId: string; title: string; text: string | null; use?: Use; plan?: boolean }): Promise<string> {
    if (!this.#projects.some((one) => one.id === input.projectId)) this.#projects.push({ id: input.projectId, name: input.projectId.split("/").at(-1)!, path: input.projectId });
    const place = input.projectId === homedir() || input.projectId === "home" ? "the home folder" : input.projectId.split("/").at(-1);
    this.did.push(`${input.text === null ? "empty thread" : "new thread"} in ${place} on ${this.label}${this.#with(input.use)}${input.plan ? " in plan mode" : ""}${input.text === null ? "" : `: ${input.text}`}`);
    const id = this.#add({ project: input.projectId, title: input.title, reply: "", status: input.text === null ? "idle" : "running", minutes: 0 });
    this.set(id, {});
    if (input.use) this.#use.set(id, input.use);
    return id;
  }
  async models(threadId: string | null): Promise<{ list: Model[]; now: Use | null }> {
    return { list: MODELS[this.agent], now: (threadId && this.#use.get(threadId)) || (this.agent === "t3code" ? { model: "claudeAgent/claude-opus-5-6", effort: "medium" } : { model: "opencode/deepseek-v4.1-flash-free", effort: "high" }) };
  }
  async useModel(id: string, use: Use): Promise<void> {
    this.#use.set(id, use);
    this.#note(id, `{t} changed to${this.#with(use).replace(" with", "")}`);
  }
  async send(id: string, text: string, how: { use?: Use; now?: boolean } = {}): Promise<void> {
    const question = text.includes("Just answer this.");
    this.#note(id, `${question ? "asked" : "sent to"} {t}${this.#with(how.use)}${how.now ? " right away" : ""}: ${text.split("\n\n")[0]}`);
    this.set(id, { status: "running" });
  }
  async redirect(id: string, text: string): Promise<void> {
    this.#note(id, `new plan for {t}: ${text}`);
    this.set(id, { status: "running" });
  }
  async stop(id: string): Promise<void> {
    this.#note(id, "stopped {t}");
    this.set(id, { status: "stopped", pending: null });
  }
  async approve(id: string, _pendingId: string, allow: boolean, always = false): Promise<void> {
    this.#note(id, `${allow ? "allowed" : "refused"}${always ? (this.agent === "t3code" ? " for the whole thread" : " always") : ""} in {t}`);
    this.set(id, { status: "running", pending: null });
  }
  async answer(id: string, _pendingId: string, answers: Answers): Promise<void> {
    this.#note(id, `answered {t}: ${Object.values(answers).flat().join(", ")}`);
    this.set(id, { status: "running", pending: null });
  }
  async lastReply(id: string): Promise<string | null> {
    return this.threads.get(id)?.lastReply ?? null;
  }
  async messages(id: string): Promise<Message[]> {
    const reply = this.threads.get(id)?.lastReply;
    return reply ? [{ from: "agent", text: reply }] : [];
  }
  async archive(id: string, away: boolean): Promise<void> {
    this.#note(id, away ? "archived {t}" : "brought back {t}");
    if (away) this.emit("gone", `${this.agent}:${id}`);
    else this.set(id, {});
  }
  async rename(id: string, title: string): Promise<void> {
    this.#note(id, `renamed {t} to ${title}`);
    this.set(id, { title });
  }
  async compact(id: string): Promise<void> {
    this.#note(id, "compacted {t}");
  }
  async planMode(id: string, on: boolean): Promise<void> {
    this.#note(id, `plan mode ${on ? "on" : "off"} for {t}`);
  }
  async forgetLast(id: string): Promise<boolean> {
    if (this.started) return false;
    this.#note(id, "took back the waiting message in {t}");
    return true;
  }
  async changes(id: string): Promise<Changes> {
    this.#note(id, "looked at the changed files of {t}");
    return { files: ["auth.ts", "login.tsx"], added: 12, removed: 3 };
  }
}
