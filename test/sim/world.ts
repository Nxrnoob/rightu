// A made-up workday: threads with real-looking conversations, and agents played by a language model.
// Nothing here touches T3 Code, OpenCode or any files.
import { Emitter } from "../../src/core/emitter.ts";
import type { AgentName, Answers, Connector, ConnectorEvents, Message, Pending, Project, Thread } from "../../src/core/types.ts";
import { api } from "./engine.ts";

export interface Setting {
  project: string;
  title: string;
  app: AgentName;
  messages: Message[];
  status?: Thread["status"];
  minutesAgo: number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const PLAY =
  "You play a coding agent in a test. You get a project, the conversation so far and a new message. Answer as the agent would after doing the work, with believable made-up file names, numbers and results that fit what came before. " +
  'Answer with one JSON object and nothing else. Usually {"kind":"done","reply":"..."} with a reply of 30 to 120 words that says what changed, what was not tested and what is open. ' +
  'If the work clearly needs a risky command (deleting, pushing, deploying, installing, migrating) and it was not allowed yet: {"kind":"approval","command":"..."}. ' +
  'If the message leaves a real choice open that you cannot decide: {"kind":"question","question":"...","options":["...","..."],"several":false}. ' +
  "If it is only a question, answer it in the reply and change nothing. " +
  "Stay consistent with everything said before. Do every part that was asked, and name any part you did not do. If asked for a reason, a link or a number, give one. Never say something ran, passed or is live unless you did that in this reply or an earlier one.";

export class World extends Emitter<ConnectorEvents> implements Connector {
  readonly agent: AgentName;
  readonly label: string;
  /** Everything that reached an agent, for checking afterwards. */
  readonly received: { thread: string; what: string; text: string }[] = [];
  #threads = new Map<string, { thread: Thread; messages: Message[]; run: number }>();
  #projects: Project[];
  #next = 1;

  constructor(agent: AgentName, settings: Setting[]) {
    super();
    this.agent = agent;
    this.label = agent === "t3code" ? "T3 Code" : "OpenCode";
    this.#projects = [...new Set(settings.map((setting) => setting.project))].map((name) => ({ id: name, name, path: `/nowhere/${name}` }));
    for (const setting of settings.filter((entry) => entry.app === agent)) this.#add(setting);
  }

  #add({ project, title, messages, status = "finished", minutesAgo }: Setting): string {
    const id = `${this.agent}-${this.#next++}`;
    const lastReply = messages.findLast((message) => message.from === "agent")?.text ?? null;
    this.#threads.set(id, {
      messages: [...messages],
      run: 0,
      thread: { key: `${this.agent}:${id}`, agent: this.agent, id, title, projectId: project, projectName: project, status, pending: null, lastReply, lastError: null, updatedAt: Date.now() - minutesAgo * 60_000 },
    });
    return id;
  }

  async connect(): Promise<void> {
    for (const { thread } of this.#threads.values()) this.emit("thread", { ...thread });
    this.emit("connection", true);
  }
  close(): void {}
  projects(): Project[] {
    return this.#projects;
  }

  async start({ projectId, title, text }: { projectId: string; title: string; text: string }): Promise<string> {
    const id = this.#add({ project: projectId, title, app: this.agent, messages: [], minutesAgo: 0, status: "running" });
    this.#log(id, "start", text);
    void this.#work(id, text);
    return id;
  }
  async send(id: string, text: string): Promise<void> {
    this.#log(id, "send", text);
    void this.#work(id, text);
  }
  async redirect(id: string, text: string): Promise<void> {
    this.#log(id, "redirect", text);
    void this.#work(id, `Change of plan: ${text}`);
  }
  async stop(id: string): Promise<void> {
    this.#log(id, "stop", "");
    const entry = this.#entry(id);
    entry.run++;
    this.#change(id, { status: "stopped", pending: null });
  }
  async approve(id: string, _pendingId: string, allow: boolean): Promise<void> {
    this.#log(id, allow ? "allow" : "refuse", "");
    void this.#work(id, allow ? "Allowed. Go ahead." : "The user did not allow that. Carry on without it.");
  }
  async answer(id: string, _pendingId: string, answers: Answers): Promise<void> {
    const text = Object.values(answers).flat().join(", ");
    this.#log(id, "answer", text);
    void this.#work(id, `My answer: ${text}`);
  }
  async lastReply(id: string): Promise<string | null> {
    return this.#entry(id).thread.lastReply;
  }
  async messages(id: string, limit: number): Promise<Message[]> {
    return this.#entry(id).messages.slice(-limit);
  }

  async #work(id: string, text: string): Promise<void> {
    const entry = this.#entry(id);
    const run = ++entry.run;
    entry.messages.push({ from: "user", text });
    this.#change(id, { status: "running", pending: null });
    const past = entry.messages.slice(-8).map((message) => `${message.from}: ${message.text}`).join("\n\n");
    const [written] = await Promise.all([
      api.write([{ role: "system", content: PLAY }, { role: "user", content: `Project: ${entry.thread.projectName}\nThread: ${entry.thread.title}\n\n${past}` }], { maxTokens: 500, temperature: 0.6 }).catch(() => ""),
      sleep(1500),
    ]);
    if (entry.run !== run) return;
    let played: { kind?: string; reply?: string; command?: string; question?: string; options?: string[]; several?: boolean } = {};
    try {
      played = JSON.parse(written.slice(written.indexOf("{"), written.lastIndexOf("}") + 1));
    } catch {
      played = { kind: "done", reply: written || "Done." };
    }
    const pendingId = `${id}-${run}`;
    let pending: Pending | null = null;
    if (played.kind === "approval" && played.command) pending = { kind: "approval", id: pendingId, title: "Run a command", detail: played.command };
    if (played.kind === "question" && played.question && played.options?.length) {
      pending = { kind: "question", id: pendingId, questions: [{ id: "q", text: played.question, options: played.options.map((label) => ({ label: String(label) })), multiple: Boolean(played.several) }] };
    }
    if (pending) return this.#change(id, { status: "waiting", pending });
    const reply = played.reply ?? "Done.";
    entry.messages.push({ from: "agent", text: reply });
    this.#change(id, { status: "finished", pending: null, lastReply: reply });
  }

  #entry(id: string) {
    const entry = this.#threads.get(id);
    if (!entry) throw new Error(`no thread ${id}`);
    return entry;
  }
  #change(id: string, change: Partial<Thread>): void {
    const entry = this.#entry(id);
    entry.thread = { ...entry.thread, ...change, updatedAt: Date.now() };
    this.emit("thread", { ...entry.thread });
  }
  #log(id: string, what: string, text: string): void {
    this.received.push({ thread: this.#entry(id).thread.title, what, text });
  }
}

export const WORKDAY: Setting[] = [
  { app: "t3code", project: "vicious", title: "Vicious features", minutesAgo: 90, messages: [{ from: "user", text: "Suggest three features for the prompt runner." }, { from: "agent", text: "Three ideas: prompt history with search, a side by side compare view for two models, and scheduled runs. I'd start with prompt history, since it needs only one new table. I changed nothing." }] },
  { app: "t3code", project: "vicious", title: "Server hardening", minutesAgo: 25, messages: [{ from: "user", text: "Tighten the server config before we open it up." }, { from: "agent", text: "Changed server/config.js: rate limit is now 60 requests a minute (was 120), log level is warn, and CORS only allows https://vicious.dev. The port is still 8787.\n\nNot tested: I did not load test the new limit.\n\nOpen: the admin route has no login. Do you want basic auth or should it move behind the VPN?" }] },
  { app: "t3code", project: "shop-app", title: "Fix login redirect", minutesAgo: 8, messages: [{ from: "user", text: "Users land on a blank page after login." }, { from: "agent", text: "The redirect ran before the session cookie was saved. I now wait for the session in src/auth/callback.ts. 41 of 43 tests pass. The two failing ones are in checkout.test.ts and failed before my change too. I did not test Safari." }] },
  { app: "t3code", project: "shop-app", title: "Payment webhook retries", minutesAgo: 240, messages: [{ from: "user", text: "Webhooks are lost when our API is down." }, { from: "agent", text: "Added a retry queue with five attempts, from 30 seconds to 1 hour apart, in src/payments/retry.ts. Failed events land in the payment_failures table. Needs a migration, which I have not run on staging." }] },
  { app: "opencode", project: "i3-config", title: "Dynamic i3bar media module", minutesAgo: 600, messages: [{ from: "user", text: "Show idle when nothing plays." }, { from: "agent", text: "media-toggle.sh now prints ♪ idle when the player is paused or stopped. I ran it once with Firefox paused and it printed ♪ idle. Still open: paused looks the same as idle, and clicks and lyrics were not tested again." }] },
  { app: "opencode", project: "blog", title: "Move blog to Astro", minutesAgo: 1500, messages: [{ from: "user", text: "Move the blog from Next to Astro." }, { from: "agent", text: "34 of 36 posts are moved. Two posts with custom charts still fail to build: pricing-2025 and latency-notes. The build is 4 times faster, 11 seconds instead of 46. RSS is not set up yet." }] },
];
