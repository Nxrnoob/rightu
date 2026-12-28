import { randomUUID } from "node:crypto";
import { Emitter } from "../core/emitter.ts";
import type { Answers, Changes, Connector, ConnectorEvents, Message, Origin, Pending, Project, Question, Thread, ThreadStatus } from "../core/types.ts";
import type { Model, Use } from "../core/models.ts";
import { T3Rpc } from "./t3rpc.ts";

interface ModelSelection {
  instanceId: string;
  model: string;
  options?: { id: string; value: string | boolean }[] | null;
}

interface T3Provider {
  instanceId: string;
  enabled?: boolean;
  status?: string;
  models?: { slug: string; name?: string; capabilities?: { optionDescriptors?: { id: string; role?: string; type: string; options?: { id: string }[] }[] } | null }[];
}

interface T3Project {
  id: string;
  title: string;
  workspaceRoot: string;
  defaultModelSelection: ModelSelection | null;
  archivedAt: string | null;
}

interface T3Thread {
  id: string;
  projectId: string;
  title: string;
  status: string;
  modelSelection: ModelSelection;
  worktreePath?: string | null;
  activeRunId: string | null;
  latestRunId: string | null;
  pendingRuntimeRequest: { id: string; kind: string; blocking: boolean } | null;
  lastError: unknown;
  updatedAt: string;
  archivedAt: string | null;
  deletedAt: string | null;
  lineage?: { parentThreadId: string | null };
}

interface TurnItem {
  type: string;
  status: string;
  runId: string;
  requestId?: string;
  requestKind?: string;
  prompt?: string;
  text?: string;
  streaming?: boolean;
  questions?: { id: string; question: string; options?: { label: string; description?: string }[]; multiSelect?: boolean }[];
}

interface Projection {
  turnItems?: TurnItem[];
  messages?: { role: string; text: string }[];
}

type ShellValue =
  | { kind: "snapshot"; snapshot: { threads: T3Thread[]; projects: T3Project[] } }
  | { kind: "thread.updated" | "thread.created"; thread: T3Thread }
  | { kind: "project.updated" | "project.created"; project: T3Project }
  | { kind: "synchronized" }
  | { kind: string; threadId?: string; thread?: T3Thread; project?: T3Project };

export interface T3Options {
  /** Asked at every connection, because T3 Code can come back on another port. */
  access: () => Promise<{ url: string; token: string }>;
  /** Used for new threads when the project has no default and no earlier thread. */
  model?: ModelSelection;
  /** T3 Code's own permission mode. "auto" asks about risky actions. */
  permissions?: "auto" | "approval-required";
}

const EFFORT = /^(?:effort|reasoning|reasoningEffort|thinking|thinkingLevel|variant)$/i;
/** OpenCode inside T3 Code has providers of its own, as in "opencode-go/deepseek-v4.1-flash". */
const providerOf = ({ instanceId, model }: ModelSelection) => (model.includes("/") ? model.split("/")[0]! : instanceId);
const BUSY = new Set(["queued", "preparing", "starting", "running"]);
const FAILED = new Set(["failed", "error"]);
const STOPPED = new Set(["cancelled", "interrupted", "stopped"]);

export class T3CodeConnector extends Emitter<ConnectorEvents> implements Connector {
  readonly agent = "t3code";
  readonly label = "T3 Code";
  #options: T3Options;
  #rpc: T3Rpc | null = null;
  #closing = false;
  #retry: NodeJS.Timeout | undefined;
  #raw = new Map<string, T3Thread>();
  #projects = new Map<string, T3Project>();
  #sent = new Map<string, Thread>();
  #pending = new Map<string, Pending>();
  #replies = new Map<string, { runId: string | null; text: string | null }>();
  #followed = new Set<string>();
  /** Messages from Rightu that waited for the current work. */
  #queued = new Map<string, string[]>();
  /** Agents with models of their own, such as Codex and Claude. */
  #own = new Set<string>();
  /** What each model calls its effort setting. */
  #efforts = new Map<string, string>();
  /** Threads are looked up one change at a time, so an older answer can never overwrite a newer one. */
  #work = new Map<string, Promise<void>>();

  constructor(options: T3Options) {
    super();
    this.#options = options;
  }

  async connect(): Promise<void> {
    this.#closing = false;
    await this.#open();
  }

  close(): void {
    this.#closing = true;
    clearTimeout(this.#retry);
    this.#rpc?.close();
    this.#rpc = null;
  }

  projects(): Project[] {
    return [...this.#projects.values()]
      .filter((project) => !project.archivedAt)
      .map((project) => ({ id: project.id, name: project.title, path: project.workspaceRoot }));
  }

  async start(input: { projectId: string; title: string; text: string | null; use?: Use; plan?: boolean }): Promise<string> {
    const modelSelection = input.use ? await this.#selection(input.use, this.#usual(input.projectId)) : this.#modelFor(input.projectId);
    const threadId = randomUUID();
    this.#followed.add(threadId);
    await this.#live().call("orchestration.launchThread", {
      commandId: randomUUID(),
      creationSource: "web",
      threadId,
      projectId: input.projectId,
      title: input.title,
      modelSelection,
      runtimeMode: this.#options.permissions ?? "auto",
      interactionMode: input.plan ? "plan" : "default",
      workspaceStrategy: { type: "root" },
      ...(input.text !== null && { initialMessage: { text: input.text, attachments: [] } }),
    });
    this.#follow(threadId);
    return threadId;
  }

  async models(threadId: string | null, projectId: string): Promise<{ list: Model[]; now: Use | null; usual: string[] }> {
    const now = threadId ? this.#raw.get(threadId)?.modelSelection : this.#usual(projectId);
    const effort = now?.options?.find((option) => EFFORT.test(option.id))?.value;
    const recent = [...this.#raw.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((thread) => providerOf(thread.modelSelection));
    const list = await this.#models();
    // GPT from Codex itself comes before the same one from OpenCode.
    return { list, usual: [...new Set([...recent.filter((one) => this.#own.has(one)), ...this.#own, ...recent])], now: now ? { model: `${now.instanceId}/${now.model}`, ...(typeof effort === "string" && { effort }) } : null };
  }

  async useModel(threadId: string, use: Use): Promise<void> {
    const before = this.#raw.get(threadId)?.modelSelection ?? null;
    const modelSelection = await this.#selection(use, before);
    // Another provider means another agent, which T3 Code hands the thread over to.
    const type = before && before.instanceId !== modelSelection.instanceId ? "provider.switch" : "thread.model-selection.set";
    await this.#live().command({ type, threadId, modelSelection });
  }

  async #models(): Promise<Model[]> {
    // This answer holds all of T3 Code's settings. Only the model names are kept.
    const { providers = [] } = await this.#live().call<{ providers?: T3Provider[] }>("server.getConfig", {});
    this.#efforts.clear();
    this.#own = new Set(providers.filter((provider) => provider.enabled && !provider.models?.some((model) => model.slug.includes("/"))).map((provider) => provider.instanceId));
    return providers.filter((provider) => provider.enabled && provider.status === "ready").flatMap((provider) =>
      (provider.models ?? []).map((model) => {
        const id = `${provider.instanceId}/${model.slug}`;
        const effort = model.capabilities?.optionDescriptors?.find((option) => option.type === "select" && (option.role === "reasoning" || EFFORT.test(option.id)));
        if (effort) this.#efforts.set(id, effort.id);
        return { id, name: model.name ?? model.slug, provider: providerOf({ instanceId: provider.instanceId, model: model.slug }), efforts: effort?.options?.map((option) => option.id).filter((one) => !/default/.test(one)) ?? [] };
      }),
    );
  }

  /** Other settings, such as fast mode, stay when only the effort changes. */
  async #selection(use: Use, before: ModelSelection | null): Promise<ModelSelection> {
    const at = use.model.indexOf("/");
    const [instanceId, model] = [use.model.slice(0, at), use.model.slice(at + 1)];
    if (use.effort && !this.#efforts.has(use.model)) await this.#models();
    const id = this.#efforts.get(use.model);
    const kept = before?.instanceId === instanceId && before.model === model ? (before.options ?? []) : [];
    const options = use.effort && id ? [...kept.filter((option) => option.id !== id), { id, value: use.effort }] : kept;
    return { instanceId, model, ...(options.length && { options }) };
  }

  /** T3 Code only works in projects, so a new folder is added as one. */
  async addProject(name: string, path: string): Promise<Project> {
    const known = [...this.#projects.values()].find((project) => project.workspaceRoot === path);
    const command = known ? { type: "project.update", projectId: known.id, archived: false } : { type: "project.create", projectId: randomUUID(), title: name, workspaceRoot: path };
    const project = known && !known.archivedAt ? known : await this.#live().call<T3Project>("projects.mutate", { commandId: randomUUID(), ...command });
    this.#projects.set(project.id, project);
    return { id: project.id, name: project.title, path: project.workspaceRoot };
  }

  async send(threadId: string, text: string, how: { use?: Use; now?: boolean } = {}): Promise<void> {
    const busy = this.#raw.get(threadId)?.activeRunId;
    await this.#message(threadId, text, !busy ? { type: "start_immediately" } : how.now ? { type: "steer_active", targetRunId: busy } : { type: "queue_after_active" }, how.use);
    const last = busy && !how.now ? (await this.#waiting(threadId).catch(() => [])).at(-1) : undefined;
    if (last) this.#queued.set(threadId, [...(this.#queued.get(threadId) ?? []), last]);
  }

  /** The messages that wait for the current work, newest last. */
  async #waiting(threadId: string): Promise<string[]> {
    const { runs = [] } = await this.#live().call<{ runs?: { id: string; status: string }[] }>("orchestration.getThreadProjection", { threadId, fields: ["runs"] });
    return runs.filter((run) => run.status === "queued").map((run) => run.id);
  }

  async redirect(threadId: string, text: string, how: { use?: Use } = {}): Promise<void> {
    const runId = this.#raw.get(threadId)?.activeRunId;
    await this.#message(threadId, text, runId ? { type: "restart_active", targetRunId: runId } : { type: "start_immediately" }, how.use);
  }

  async stop(threadId: string): Promise<void> {
    // What Rightu put in the queue would otherwise run later. What the user typed there stays, on hold.
    const mine = this.#queued.get(threadId) ?? [];
    this.#queued.delete(threadId);
    const waiting = mine.length ? await this.#waiting(threadId).catch(() => []) : [];
    for (const runId of mine.filter((id) => waiting.includes(id))) await this.#live().command({ type: "queued-run.cancel", threadId, runId }).catch(() => {});
    // A thread that is only just starting gets its run a moment later.
    let runId = this.#raw.get(threadId)?.activeRunId;
    for (let i = 0; !runId && i < 30 && BUSY.has(this.#raw.get(threadId)?.status ?? "queued"); i++) {
      await wait(100);
      runId = this.#raw.get(threadId)?.activeRunId;
    }
    if (runId) await this.#live().command({ type: "run.interrupt", threadId, runId, reason: "Stopped by voice", holdQueue: true });
  }

  async approve(threadId: string, pendingId: string, allow: boolean, always = false): Promise<void> {
    await this.#respond(threadId, pendingId, { decision: allow ? (always ? "acceptForSession" : "accept") : "decline" });
  }

  async archive(threadId: string, away: boolean): Promise<void> {
    await this.#live().command({ type: away ? "thread.archive" : "thread.unarchive", threadId });
  }

  async rename(threadId: string, title: string): Promise<void> {
    await this.#live().command({ type: "thread.metadata.update", threadId, title });
  }

  async compact(threadId: string): Promise<void> {
    await this.send(threadId, "/compact");
  }

  async planMode(threadId: string, on: boolean): Promise<void> {
    await this.#live().command({ type: "thread.interaction-mode.set", threadId, interactionMode: on ? "plan" : "default" });
  }

  async forgetLast(threadId: string): Promise<boolean> {
    // Only what Rightu sent. The user may have typed another one in T3 Code since.
    const waiting = await this.#waiting(threadId);
    const last = this.#queued.get(threadId)?.findLast((id) => waiting.includes(id));
    if (!last) return false;
    await this.#live().command({ type: "queued-run.cancel", threadId, runId: last });
    return true;
  }

  async changes(threadId: string): Promise<Changes> {
    const raw = this.#raw.get(threadId);
    const cwd = raw?.worktreePath ?? this.#projects.get(raw?.projectId ?? "")?.workspaceRoot;
    const { workingTree } = await this.#live().call<{ workingTree?: { files?: { path: string }[]; insertions?: number; deletions?: number } }>("vcs.refreshStatus", { cwd });
    return { files: workingTree?.files?.map((file) => file.path) ?? [], added: workingTree?.insertions ?? 0, removed: workingTree?.deletions ?? 0 };
  }

  async answer(threadId: string, pendingId: string, answers: Answers): Promise<void> {
    await this.#respond(threadId, pendingId, { answers });
  }

  async lastReply(threadId: string): Promise<string | null> {
    return (await this.messages(threadId, Infinity)).findLast((message) => message.from === "agent")?.text ?? null;
  }

  async messages(threadId: string, limit: number): Promise<Message[]> {
    const projection = await this.#live().call<Projection>("orchestration.getThreadProjection", { threadId, fields: ["messages"] });
    return (projection.messages ?? [])
      .filter(({ role, text }) => (role === "assistant" || role === "user") && text.trim())
      .slice(-limit)
      .map(({ role, text }) => ({ from: role === "user" ? "user" : "agent", text }));
  }

  #live(): T3Rpc {
    if (!this.#rpc) throw new Error("T3 Code is not connected");
    return this.#rpc;
  }

  async #open(): Promise<void> {
    const { url, token } = await this.#options.access();
    const rpc = await T3Rpc.open(url, token);
    if (this.#closing) return rpc.close();
    this.#rpc = rpc;
    await new Promise<void>((resolve, reject) => {
      rpc
        .subscribe("orchestration.subscribeShell", { requestCompletionMarker: true }, (values) => {
          for (const value of values as ShellValue[]) {
            this.#receive(value);
            if (value.kind === "synchronized") resolve();
          }
        })
        .then(() => rpc.close(), (error: Error) => (reject(error), rpc.close()));
    });
    for (const id of this.#followed) this.#follow(id);
    this.emit("connection", true);
    void rpc.closed.then((reason) => {
      if (this.#rpc !== rpc) return;
      this.#rpc = null;
      if (this.#closing) return;
      this.emit("connection", false, reason);
      this.#reconnect(1000);
    });
  }

  #reconnect(delay: number): void {
    this.#retry = setTimeout(() => {
      this.#open().catch((error: Error) => {
        if (this.#closing) return;
        this.emit("connection", false, error.message);
        this.#reconnect(Math.min(delay * 2, 30_000));
      });
    }, delay);
  }

  #receive(value: ShellValue): void {
    if (value.kind === "snapshot" && "snapshot" in value) {
      for (const project of value.snapshot.projects) this.#projects.set(project.id, project);
      // A second, empty snapshot can arrive. It must not wipe what is known, so this only adds.
      for (const thread of value.snapshot.threads) this.#change(thread);
      const listed = new Set(value.snapshot.threads.map((thread) => thread.id));
      if (listed.size) for (const id of this.#sent.keys()) if (!listed.has(id)) this.#forget(id);
    } else if ("project" in value && value.project) {
      this.#projects.set(value.project.id, value.project);
    } else if ("thread" in value && value.thread) {
      this.#change(value.thread);
    } else if (/^thread\.(deleted|archived|removed)$/.test(value.kind) && "threadId" in value && value.threadId) {
      this.#forget(value.threadId);
    }
  }

  #change(raw: T3Thread): void {
    if (raw.deletedAt || raw.archivedAt) return this.#forget(raw.id);
    this.#raw.set(raw.id, raw);
    const queued = (this.#work.get(raw.id) ?? Promise.resolve()).then(() => this.#publish(raw)).catch(() => {});
    this.#work.set(raw.id, queued);
  }

  #forget(id: string): void {
    this.#raw.delete(id);
    this.#pending.delete(id);
    this.#replies.delete(id);
    this.#followed.delete(id);
    if (this.#sent.delete(id)) this.emit("gone", `t3code:${id}`);
  }

  async #publish(raw: T3Thread): Promise<void> {
    if (this.#raw.get(raw.id) !== raw) return; // a newer change is already queued
    // Subagents report through their parent thread.
    if (raw.lineage?.parentThreadId) return;
    const pending = await this.#pendingFor(raw);
    const status = statusOf(raw, pending);
    const before = this.#sent.get(raw.id);
    const thread: Thread = {
      key: `t3code:${raw.id}`,
      agent: "t3code",
      origin: originOf(raw.modelSelection),
      id: raw.id,
      title: raw.title,
      projectId: raw.projectId,
      projectName: this.#projects.get(raw.projectId)?.title ?? "",
      status,
      pending,
      lastReply: await this.#replyFor(raw, status, before),
      lastError: plainError(raw.lastError),
      updatedAt: Date.parse(raw.updatedAt) || Date.now(),
    };
    if (this.#raw.get(raw.id) !== raw) return;
    if (before && same(before, thread)) return;
    this.#sent.set(raw.id, thread);
    this.emit("thread", thread);
  }

  async #pendingFor(raw: T3Thread): Promise<Pending | null> {
    const request = raw.pendingRuntimeRequest;
    // A cancelled thread keeps its old request, marked as not blocking.
    if (!request || !request.blocking || !raw.activeRunId) {
      this.#pending.delete(raw.id);
      return null;
    }
    const known = this.#pending.get(raw.id);
    if (known?.id === request.id) return known;
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt) await wait(300);
      if (this.#raw.get(raw.id)?.pendingRuntimeRequest?.id !== request.id) return null;
      const projection = await this.#live()
        .call<Projection>("orchestration.getThreadProjection", { threadId: raw.id, fields: ["turnItems"] })
        .catch(() => null);
      // The details can arrive a moment after the request itself.
      const item = projection?.turnItems?.find((entry) => entry.requestId === request.id);
      if (!item) continue;
      const pending = toPending(request, item);
      this.#pending.set(raw.id, pending);
      return pending;
    }
    return { kind: "approval", id: request.id, title: "Do something T3 Code did not describe", detail: "Look at the thread in T3 Code before you allow this." };
  }

  /** Only a thread that ends while Rightu is watching needs its reply. Older ones are looked up when asked about. */
  async #replyFor(raw: T3Thread, status: ThreadStatus, before: Thread | undefined): Promise<string | null> {
    const known = this.#replies.get(raw.id);
    if (status !== "finished" || !before || (before.status === "finished" && !known)) return known?.text ?? null;
    if (known && known.runId === raw.latestRunId) return known.text;
    const text = await this.lastReply(raw.id).catch(() => null);
    this.#replies.set(raw.id, { runId: raw.latestRunId, text });
    return text;
  }

  /** Watches one thread closely, for the short messages an agent writes while it works. */
  #follow(threadId: string): void {
    const rpc = this.#rpc;
    if (!rpc) return;
    const told = new Set<string>();
    void rpc
      .subscribe("orchestration.subscribeThread", { threadId, requestCompletionMarker: true }, (values) => {
        for (const value of values as { kind: string; event?: { type: string; payload: TurnItem & { id: string } } }[]) {
          const item = value.event?.type === "turn-item.updated" ? value.event.payload : undefined;
          if (item?.type !== "assistant_message" || item.status !== "completed" || item.streaming || !item.text?.trim()) continue;
          if (told.has(item.id)) continue;
          told.add(item.id);
          this.emit("progress", `t3code:${threadId}`, item.text);
        }
      })
      .catch(() => {});
  }

  /** Null in a new T3 Code, where no model has been used yet. */
  #usual(projectId: string): ModelSelection | null {
    try {
      return this.#modelFor(projectId);
    } catch {
      return null;
    }
  }

  #modelFor(projectId: string): ModelSelection {
    const latest = (threads: T3Thread[]) => threads.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]?.modelSelection;
    // A model that just failed, for example without credits, would fail in the next thread too.
    const worked = [...this.#raw.values()].filter((thread) => !thread.lastError && !/fail|error/i.test(thread.status));
    const all = worked.length ? worked : [...this.#raw.values()];
    const model =
      this.#options.model ??
      this.#projects.get(projectId)?.defaultModelSelection ??
      latest(all.filter((thread) => thread.projectId === projectId)) ??
      latest(all);
    if (!model) throw new Error("Pick a model in T3 Code first, by starting one thread there");
    return { instanceId: model.instanceId, model: model.model, ...(model.options?.length && { options: model.options }) };
  }

  async #message(threadId: string, text: string, dispatchMode: object, use?: Use): Promise<void> {
    if (!this.#followed.has(threadId)) {
      this.#followed.add(threadId);
      this.#follow(threadId);
    }
    await this.#live().command({
      type: "message.dispatch",
      createdBy: "user",
      creationSource: "web",
      threadId,
      messageId: randomUUID(),
      text,
      attachments: [],
      dispatchMode,
      // With the message, a waiting one keeps its own model, and a busy thread does not refuse it.
      ...(use && { modelSelection: await this.#selection(use, this.#raw.get(threadId)?.modelSelection ?? null) }),
      // T3 Code names a thread after its first message, if it still has this title.
      ...(this.#raw.get(threadId)?.title === "New thread" && { titleSeed: text }),
    });
  }

  async #respond(threadId: string, requestId: string, body: object): Promise<void> {
    if (this.#raw.get(threadId)?.pendingRuntimeRequest?.id !== requestId) throw new Error("That request is no longer waiting");
    await this.#live().command({ type: "runtime-request.respond", threadId, requestId, ...body });
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function statusOf(raw: T3Thread, pending: Pending | null): ThreadStatus {
  if (pending) return "waiting";
  if (raw.activeRunId || BUSY.has(raw.status)) return "running";
  if (raw.status === "completed") return "finished";
  if (FAILED.has(raw.status)) return "failed";
  if (STOPPED.has(raw.status)) return "stopped";
  return "idle";
}

/** T3 Code can have several of one kind, such as "claudeAgent_work". Those it runs without a colour of their own get T3's. */
export function originOf(selection: { instanceId: string; model: string } | null | undefined): Origin {
  const [agent, model] = [selection?.instanceId ?? "", selection?.model ?? ""];
  if (/^claude/i.test(agent)) return "claude";
  if (/^(?:antigravity|gemini|agy)/i.test(agent)) return "gemini";
  if (/^opencode/i.test(agent)) return "opencode";
  return /\bgemini\b/i.test(model) ? "gemini" : "t3";
}

const TITLES: Record<string, string> = {
  command: "Run a command",
  "file-change": "Change files",
  "file-read": "Read files",
};

function toPending(request: { id: string; kind: string }, item: TurnItem | undefined): Pending {
  if (item?.type === "user_input_request" || request.kind === "user_input") {
    const questions: Question[] = (item?.questions ?? []).map((question) => ({
      id: question.id,
      text: question.question,
      options: (question.options ?? []).map(({ label, description }) => (description ? { label, description } : { label })),
      multiple: question.multiSelect ?? false,
    }));
    return { kind: "question", id: request.id, questions };
  }
  const kind = item?.requestKind ?? request.kind;
  return { kind: "approval", id: request.id, title: TITLES[kind] ?? "Do something that needs your OK", detail: item?.prompt ?? "", always: { scope: "thread", covers: [] } };
}

function plainError(error: unknown): string | null {
  if (!error) return null;
  if (typeof error === "string") return error;
  const message = (error as { message?: unknown }).message;
  return typeof message === "string" ? message : "Something went wrong";
}

function same(a: Thread, b: Thread): boolean {
  return JSON.stringify({ ...a, updatedAt: 0 }) === JSON.stringify({ ...b, updatedAt: 0 });
}
