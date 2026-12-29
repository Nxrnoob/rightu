import { isAbsolute } from "node:path";
import { closestEffort, type Model, type Use } from "../core/models.ts";
import { Emitter } from "../core/emitter.ts";
import { onlyReads } from "../core/safe.ts";
import type {
  Answers,
  Changes, Connector,
  ConnectorEvents,
  Message,
  Option,
  Pending,
  Project,
  Question,
  Thread,
  ThreadStatus,
} from "../core/types.ts";

export interface OpenCodeModel {
  providerID: string;
  id: string;
}

export interface OpenCodeAccess {
  url: string;
  password: string;
  username?: string;
}

export type OpenCodeConnectorOptions = (OpenCodeAccess | { access: () => Promise<OpenCodeAccess> }) & { model?: OpenCodeModel };

type FormFieldType = "string" | "number" | "integer" | "boolean" | "multiselect" | "external";
type FormValue = string | number | boolean | string[];

interface FormFieldSpec {
  key: string;
  type: FormFieldType;
  options: Array<{ value: string; label: string; description?: string }>;
  custom: boolean;
}

interface ParsedForm {
  pending: Extract<Pending, { kind: "question" }>;
  fields: FormFieldSpec[];
}

interface ThreadState {
  thread: Thread;
  directory: string;
  pendingQueue: Pending[];
  forms: Map<string, FormFieldSpec[]>;
  shellIds: Set<string>;
  /** Held back from progress until another text block, tool call, or prompt interaction follows. */
  unflushedText: string | null;
}

interface RunWaiter {
  resolve: () => void;
  cleanup: () => void;
}

const BACKOFF_INITIAL_MS = 1000;
const BACKOFF_MAX_MS = 30_000;
const REDIRECT_WAIT_MS = 5000;
/** Many of them are subagents, which are left out. */
const RECENT_SESSION_LIMIT = 150;

/** Every command is asked about. Rightu itself says yes to plain reading (see safe.ts). */
const ASK_FIRST = ["shell", "bash"].map((action) => ({ action, resource: "*", effect: "ask" as const }));
const REQUEST_TIMEOUT_MS = 15_000;

const BUSY_NOW = new Set<string>(["running", "waiting"]);

interface ModelRef {
  providerID: string;
  id: string;
  variant?: string;
}

function toModelRef(raw: unknown): ModelRef | null {
  if (!isRecord(raw)) return null;
  const [providerID, id, variant] = [asString(raw.providerID), asString(raw.id), asString(raw.variant)];
  return providerID && id ? { providerID, id, ...(variant && { variant }) } : null;
}

function modelRef(use: Use): ModelRef {
  const at = use.model.indexOf("/");
  return { providerID: use.model.slice(0, at), id: use.model.slice(at + 1), ...(use.effort && { variant: use.effort }) };
}

const inFolder = (directory: string) => (directory ? `?location[directory]=${encodeURIComponent(directory)}` : "");

export class OpenCodeConnector extends Emitter<ConnectorEvents> implements Connector {
  readonly agent = "opencode" as const;
  readonly label = "OpenCode";
  /** OpenCode works in any folder, not only in projects it knows. */
  readonly anyFolder = true;

  #access: () => Promise<OpenCodeAccess>;
  #baseUrl = "";
  #authHeader = "";
  #secrets: string[] = [];
  #model?: OpenCodeModel;

  #projects: Project[] = [];
  #states = new Map<string, ThreadState>();
  #shellToSession = new Map<string, string>();
  /** Sessions Rightu started. Others follow the rules their user chose. */
  #started = new Set<string>();
  /** Subagent sessions and the session they work for. Only their requests are shown, on the parent. */
  #parents = new Map<string, string>();
  /** Requests that a subagent made, with the session they must be answered in. */
  #askedBy = new Map<string, string>();
  #sentLast = new Map<string, string>();
  /** Older sessions that were looked up. They stay, although the list leaves them out. */
  #looked = new Set<string>();
  /** Messages from Rightu that waited for the current work. */
  #queued = new Map<string, string[]>();
  /** The agent that worked before plan mode. */
  #before = new Map<string, string>();
  #emittedSnapshots = new Map<string, string>();
  #runWaiters = new Map<string, Set<RunWaiter>>();

  #closed = false;
  #streamAbort: AbortController | null = null;
  #retryTimer: ReturnType<typeof setTimeout> | null = null;
  #backoffMs = BACKOFF_INITIAL_MS;

  constructor(options: OpenCodeConnectorOptions) {
    super();
    this.#access = "access" in options ? options.access : async () => options;
    this.#model = options.model;
  }

  /** Looked up at every connection, because OpenCode's background service changes port and password. */
  async #lookUp(): Promise<void> {
    const { url, password, username = "opencode" } = await this.#access();
    const token = Buffer.from(`${username}:${password}`).toString("base64");
    this.#baseUrl = url.replace(/\/+$/, "");
    this.#authHeader = `Basic ${token}`;
    this.#secrets = [...new Set([password, encodeURIComponent(password), token].filter(Boolean))].sort((x, y) => y.length - x.length);
  }

  async connect(): Promise<void> {
    if (this.#closed) throw new Error("OpenCode connector is closed");
    const { res } = await this.#openAndReload();
    if (!res) return;
    this.#backoffMs = BACKOFF_INITIAL_MS;
    this.emit("connection", true);
    for (const state of this.#states.values()) this.#emitThread(state, true, false);
    this.#consumeEventStream(res);
  }

  close(): void {
    this.#closed = true;
    if (this.#retryTimer !== null) {
      clearTimeout(this.#retryTimer);
      this.#retryTimer = null;
    }
    if (this.#streamAbort !== null) {
      this.#streamAbort.abort();
      this.#streamAbort = null;
    }
    for (const waiters of this.#runWaiters.values()) {
      for (const waiter of waiters) waiter.resolve();
    }
    this.#runWaiters.clear();
  }

  projects(): Project[] {
    return this.#projects.map((p) => ({ ...p }));
  }

  async models(threadId: string | null, projectId: string): Promise<{ list: Model[]; now: Use | null; usual: string[] }> {
    const directory = threadId ? (this.#states.get(threadId)?.directory ?? "") : (this.projects().find((p) => p.id === projectId)?.path ?? (isAbsolute(projectId) ? projectId : ""));
    const [list, now, usual] = await Promise.all([this.#models(directory), this.#modelNow(threadId, directory), this.#modelNow(null, directory).catch(() => null)]);
    return { list, usual: usual ? [usual.providerID] : [], now: now && { model: `${now.providerID}/${now.id}`, ...(now.variant && { effort: now.variant }) } };
  }

  async useModel(threadId: string, use: Use): Promise<void> {
    await this.#requestJson("POST", `/api/session/${encodeURIComponent(threadId)}/model`, { model: modelRef(use) });
  }

  async #models(directory: string): Promise<Model[]> {
    const res = await this.#requestJson("GET", `/api/model${inFolder(directory)}`);
    // Providers' keys can be in this answer. Only names are kept.
    return (isRecord(res) ? asArray(res.data) : []).filter(isRecord).flatMap((raw) => {
      const [id, provider] = [asString(raw.id), asString(raw.providerID)];
      if (!id || !provider || raw.enabled === false) return [];
      return [{ id: `${provider}/${id}`, name: nonEmpty(raw.name) ?? id, provider, efforts: asArray(raw.variants).filter(isRecord).flatMap((variant) => asString(variant.id) ?? []) }];
    });
  }

  /** A new thread has no model of its own until it runs. It gets the one of the agent that starts. */
  async #modelNow(threadId: string | null, directory: string): Promise<ModelRef | null> {
    const session = threadId ? await this.#requestJson("GET", `/api/session/${encodeURIComponent(threadId)}`) : null;
    const data = isRecord(session) && isRecord(session.data) ? session.data : {};
    const own = toModelRef(data.model);
    if (own) return own;
    const res = await this.#requestJson("GET", `/api/agent${inFolder(directory)}`);
    const agents = (isRecord(res) ? asArray(res.data) : []).filter(isRecord);
    const agent = agents.find((raw) => data.agent && raw.id === data.agent) ?? agents.find((raw) => raw.mode === "primary" && !raw.hidden);
    const model = toModelRef(agent?.model);
    if (model) return model;
    const usual = await this.#requestJson("GET", `/api/model/default${inFolder(directory)}`);
    return toModelRef(isRecord(usual) ? (usual.data ?? usual) : null);
  }

  /**
   * OpenCode takes a variant that the model does not have, and then every message fails. This gives
   * the closest one it does have, or null when nothing is wrong.
   */
  async #betterVariant(threadId: string | null, directory: string): Promise<ModelRef | null> {
    try {
      const now = await this.#modelNow(threadId, directory);
      if (!now?.variant || now.variant === "default") return null;
      const model = (await this.#models(directory)).find((one) => one.id === `${now.providerID}/${now.id}`);
      if (!model || model.efforts.includes(now.variant)) return null;
      const variant = closestEffort(now.variant, model.efforts);
      return { providerID: now.providerID, id: now.id, ...(variant && { variant }) };
    } catch {
      return null;
    }
  }

  async #repairVariant(threadId: string): Promise<void> {
    const model = await this.#betterVariant(threadId, this.#states.get(threadId)?.directory ?? "");
    if (model) await this.#requestJson("POST", `/api/session/${encodeURIComponent(threadId)}/model`, { model }).catch(() => {});
  }

  async start(input: { projectId: string; title: string; text: string | null; use?: Use; plan?: boolean }): Promise<string> {
    const project = this.#projects.find((p) => p.id === input.projectId) ?? (isAbsolute(input.projectId) ? this.#ensureProject(null, input.projectId) : null);
    if (!project) throw new Error(`Unknown project id: ${input.projectId}`);

    const body: Record<string, unknown> = {
      title: input.title,
      location: { directory: project.path },
      permissions: ASK_FIRST,
    };
    if (input.plan) body.agent = "plan";
    if (input.use) body.model = modelRef(input.use);
    else if (this.#model) body.model = { providerID: this.#model.providerID, id: this.#model.id };
    else {
      const model = await this.#betterVariant(null, project.path);
      if (model) body.model = model;
    }

    const res = await this.#requestJson("POST", "/api/session", body);
    const sessionId = isRecord(res) && isRecord(res.data) ? asString(res.data.id) : null;
    if (!sessionId) throw new Error("OpenCode did not return a session id");

    this.#started.add(sessionId);
    const state = this.#ensureState(sessionId, project.path, project.id, input.title);
    state.unflushedText = null;
    state.thread.status = input.text === null ? "idle" : "running";
    state.thread.lastError = null;
    this.#emitThread(state);
    if (input.text === null) return sessionId;
    this.#sentLast.set(sessionId, input.text);

    try {
      await this.#requestJson("POST", `/api/session/${encodeURIComponent(sessionId)}/prompt`, {
        text: input.text,
      });
    } catch (error) {
      state.thread.status = "failed";
      state.thread.lastError = this.#redact(rawErrorText(error));
      this.#emitThread(state);
      throw error;
    }
    return sessionId;
  }

  async send(threadId: string, text: string, how: { use?: Use; now?: boolean } = {}): Promise<void> {
    // Set first: a run can fail before the answer to this request is read.
    const state = this.#states.get(threadId);
    const before = state?.thread.status;
    if (state && before !== "waiting") {
      state.unflushedText = null;
      state.thread.status = "running";
      state.thread.lastError = null;
      this.#emitThread(state);
    }
    try {
      const busy = Boolean(before && BUSY_NOW.has(before));
      if (!busy) this.#sentLast.set(threadId, text);
      if (how.use) await this.useModel(threadId, how.use);
      else if (!busy) await this.#repairVariant(threadId);
      const sent = await this.#requestJson("POST", `/api/session/${encodeURIComponent(threadId)}/prompt`, { text, ...(busy && { delivery: how.now ? "steer" : "queue" }) });
      const id = isRecord(sent) && isRecord(sent.data) ? asString(sent.data.id) : null;
      if (busy && !how.now && id) this.#queued.set(threadId, [...(this.#queued.get(threadId) ?? []), id]);
    } catch (error) {
      if (state && before && state.thread.status === "running") {
        state.thread.status = before;
        this.#emitThread(state);
      }
      throw error;
    }
  }

  async redirect(threadId: string, text: string, how: { use?: Use } = {}): Promise<void> {
    const status = this.#states.get(threadId)?.thread.status;
    const ended =
      status === undefined || status === "running" || status === "waiting"
        ? this.#waitForRunEnd(threadId, REDIRECT_WAIT_MS)
        : null;

    let result: unknown;
    try {
      result = await this.#requestJson("POST", `/api/session/${encodeURIComponent(threadId)}/interrupt`);
    } catch (error) {
      ended?.cancel();
      throw error;
    }

    if (ended) {
      if (isRecord(result) && result.interrupted === false) ended.cancel();
      else await ended.promise;
    }
    await this.send(threadId, text, how);
  }

  async stop(threadId: string): Promise<void> {
    // Otherwise what Rightu put in the queue would still run, together with the next message.
    const mine = this.#queued.get(threadId) ?? [];
    this.#queued.delete(threadId);
    const path = `/api/session/${encodeURIComponent(threadId)}/inbox`;
    const waiting = mine.length ? (await this.#fetchDataArray(path).catch(() => [] as unknown[])).filter(isRecord).map((item) => asString(item.id)) : [];
    await Promise.all(mine.filter((id) => waiting.includes(id)).map((id) => this.#requestJson("DELETE", `${path}/${encodeURIComponent(id)}`).catch(() => {})));
    await this.#requestJson("POST", `/api/session/${encodeURIComponent(threadId)}/interrupt`);
    await this.#stopSessionShells(threadId);
  }

  async archive(threadId: string, away: boolean): Promise<void> {
    await this.#requestJson("PATCH", `/api/session/${encodeURIComponent(threadId)}`, { archived: away });
    if (away) {
      this.#removeSession(threadId);
      return this.emit("gone", `${this.agent}:${threadId}`);
    }
    for (const state of (await this.#reloadState()).changed) if (state.thread.id === threadId) this.#emitThread(state);
  }

  async rename(threadId: string, title: string): Promise<void> {
    await this.#requestJson("PATCH", `/api/session/${encodeURIComponent(threadId)}`, { title });
    // OpenCode does not report a new name.
    const state = this.#states.get(threadId);
    if (!state) return;
    state.thread.title = title;
    this.#emitThread(state);
  }

  async compact(threadId: string): Promise<void> {
    await this.#requestJson("POST", `/api/session/${encodeURIComponent(threadId)}/compact`, {});
  }

  async planMode(threadId: string, on: boolean): Promise<void> {
    const session = await this.#requestJson("GET", `/api/session/${encodeURIComponent(threadId)}`);
    const agent = isRecord(session) && isRecord(session.data) ? asString(session.data.agent) : null;
    if (on && agent !== "plan") this.#before.set(threadId, agent ?? "build");
    await this.#requestJson("POST", `/api/session/${encodeURIComponent(threadId)}/agent`, { agent: on ? "plan" : (this.#before.get(threadId) ?? "build") });
  }

  async forgetLast(threadId: string): Promise<boolean> {
    const waiting = (await this.#fetchDataArray(`/api/session/${encodeURIComponent(threadId)}/inbox`)).filter(isRecord);
    // Only what Rightu sent. The user may have typed another one in OpenCode since.
    const id = this.#queued.get(threadId)?.findLast((mine) => waiting.some((item) => item.id === mine));
    if (!id) return false;
    await this.#requestJson("DELETE", `/api/session/${encodeURIComponent(threadId)}/inbox/${encodeURIComponent(id)}`);
    return true;
  }

  async changes(threadId: string): Promise<Changes> {
    const files = (await this.#fetchDataArray(`/api/session/${encodeURIComponent(threadId)}/diff`)).filter(isRecord);
    const sum = (name: string) => files.reduce((total, file) => total + (typeof file[name] === "number" ? file[name] : 0), 0);
    return { files: files.flatMap((file) => asString(file.file) ?? asString(file.path) ?? []), added: sum("additions"), removed: sum("deletions") };
  }

  async find(name: string): Promise<void> {
    const words = name.split(/\s+/).filter((word) => word.length > 2).slice(0, 4);
    const found = await Promise.all(words.map((word) => this.#fetchDataArray(`/api/session?limit=20&search=${encodeURIComponent(word)}`)));
    for (const raw of found.flat().filter(isRecord)) {
      const id = asString(raw.id);
      if (!id || raw.parentID || this.#states.has(id) || (isRecord(raw.time) && raw.time.archived)) continue;
      const dir = sessionDirectory(raw);
      const state = this.#ensureState(id, dir, asString(raw.projectID), nonEmpty(raw.title));
      this.#looked.add(id);
      const project = this.#ensureProject(asString(raw.projectID), dir);
      state.thread.projectId = project.id;
      state.thread.projectName = project.name;
      state.thread.status = parseOutcome(raw.outcome);
      if (isRecord(raw.time) && typeof raw.time.updated === "number") state.thread.updatedAt = raw.time.updated;
      this.#emitThread(state);
    }
  }

  #noteParent(raw: Record<string, unknown>): void {
    const id = asString(raw.id);
    const parent = asString(raw.parentID);
    if (id && parent) this.#parents.set(id, parent);
  }

  /** The session the user knows about, for a request that may come from a subagent. */
  #ownerOf(sessionId: string, pendingId: string | null): string {
    let owner = sessionId;
    for (let parent = this.#parents.get(owner); parent; parent = this.#parents.get(owner)) owner = parent;
    if (owner !== sessionId && pendingId) this.#askedBy.set(pendingId, sessionId);
    return owner;
  }

  async approve(threadId: string, pendingId: string, allow: boolean, always = false): Promise<void> {
    this.#mustBeWaiting(threadId, pendingId);
    await this.#requestJson(
      "POST",
      `/api/session/${encodeURIComponent(this.#askedBy.get(pendingId) ?? threadId)}/permission/${encodeURIComponent(pendingId)}/reply`,
      // With a message, a "no" lets the agent carry on another way. Without one, it ends the run.
      allow ? { decision: always ? "always" : "once" } : { decision: "reject", message: "The user did not allow this. Do not try it again." },
    );
    this.#resolvePending(threadId, pendingId);
  }

  async answer(threadId: string, pendingId: string, answers: Answers): Promise<void> {
    this.#mustBeWaiting(threadId, pendingId);
    let fields = this.#states.get(threadId)?.forms.get(pendingId);
    if (!fields) {
      const raw = await this.#requestJson(
        "GET",
        `/api/session/${encodeURIComponent(this.#askedBy.get(pendingId) ?? threadId)}/form/${encodeURIComponent(pendingId)}`,
      );
      const parsed = isRecord(raw) && isRecord(raw.data) ? parseQuestionForm(raw.data) : null;
      if (!parsed) throw new Error(`Form ${pendingId} not found or is not a question form`);
      fields = parsed.fields;
    }

    await this.#requestJson(
      "POST",
      `/api/session/${encodeURIComponent(this.#askedBy.get(pendingId) ?? threadId)}/form/${encodeURIComponent(pendingId)}/reply`,
      { answer: buildFormAnswer(fields, answers) },
    );
    this.#resolvePending(threadId, pendingId);
  }

  #mustBeWaiting(threadId: string, pendingId: string): void {
    if (this.#states.get(threadId)?.thread.pending?.id !== pendingId) throw new Error("That request is no longer waiting");
  }

  async lastReply(threadId: string): Promise<string | null> {
    const state = this.#states.get(threadId);
    if (state?.thread.lastReply !== null && state?.thread.lastReply !== undefined) {
      return state.thread.lastReply;
    }

    const reply = await this.#fetchLastReply(threadId);
    if (reply !== null && state) {
      state.thread.lastReply = reply;
      this.#emitThread(state);
    }
    return reply;
  }

  async #fetchLastReply(threadId: string): Promise<string | null> {
    return extractLastAssistantText(await this.#fetchDataArray(`/api/session/${encodeURIComponent(threadId)}/message?type=assistant&order=desc&limit=10`));
  }

  async messages(threadId: string, limit: number): Promise<Message[]> {
    const raw = await this.#fetchDataArray(`/api/session/${encodeURIComponent(threadId)}/message?order=desc&limit=${Math.min(limit * 6, 100)}`);
    const messages: Message[] = [];
    for (const item of raw) {
      if (!isRecord(item) || (item.type !== "assistant" && item.type !== "user")) continue;
      const text = messageText(item);
      if (text) messages.push({ from: item.type === "user" ? "user" : "agent", text });
      if (messages.length === limit) break;
    }
    return messages.reverse();
  }

  async #openAndReload(): Promise<{ res: Response | null; changed: ThreadState[]; goneIds: string[] }> {
    await this.#lookUp();
    const res = await this.#openEventStream();
    let reloaded: { changed: ThreadState[]; goneIds: string[] };
    try {
      reloaded = await this.#reloadState();
    } catch (error) {
      this.#streamAbort?.abort();
      this.#streamAbort = null;
      throw error;
    }
    if (this.#closed) {
      this.#streamAbort?.abort();
      this.#streamAbort = null;
      return { res: null, changed: [], goneIds: [] };
    }
    return { res, ...reloaded };
  }

  async #openEventStream(): Promise<Response> {
    this.#streamAbort?.abort();
    const ac = new AbortController();
    this.#streamAbort = ac;

    let res: Response;
    try {
      res = await fetch(`${this.#baseUrl}/api/event`, {
        headers: { accept: "text/event-stream", authorization: this.#authHeader },
        signal: ac.signal,
      });
    } catch (error) {
      // Its address is still noted after it has quit.
      if (error instanceof Error && (error.cause as { code?: string } | undefined)?.code === "ECONNREFUSED") throw new Error("OpenCode is not running");
      throw new Error(this.#redact(`Failed to connect to OpenCode event stream: ${rawErrorText(error)}`));
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(this.#httpErrorMessage("GET", "/api/event", res.status, body));
    }
    if (!res.body) throw new Error("OpenCode event stream returned an empty body");
    return res;
  }

  #consumeEventStream(res: Response): void {
    const body = res.body;
    if (!body) return;
    void (async () => {
      let dropReason = "Event stream closed";
      try {
        const decoder = new TextDecoder();
        let buffer = "";
        for await (const chunk of body) {
          if (this.#closed) return;
          buffer = (buffer + decoder.decode(chunk, { stream: true })).replace(/\r\n/g, "\n");
          let sep: number;
          while ((sep = buffer.indexOf("\n\n")) >= 0) {
            const frame = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            const data = frame
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => (line.startsWith("data: ") ? line.slice(6) : line.slice(5)))
              .join("\n");
            const parsed = data ? parseJson(data) : null;
            if (isRecord(parsed)) this.#handleEvent(parsed);
          }
        }
      } catch (error) {
        if (this.#closed || (error instanceof Error && error.name === "AbortError")) return;
        dropReason = this.#redact(rawErrorText(error));
      }
      if (this.#closed) return;
      this.emit("connection", false, this.#redact(dropReason));
      this.#scheduleReconnect();
    })();
  }

  #scheduleReconnect(): void {
    if (this.#closed || this.#retryTimer !== null) return;
    const delay = this.#backoffMs;
    this.#backoffMs = Math.min(this.#backoffMs * 2, BACKOFF_MAX_MS);
    this.#retryTimer = setTimeout(() => {
      this.#retryTimer = null;
      void this.#reconnect();
    }, delay);
  }

  async #reconnect(): Promise<void> {
    if (this.#closed) return;
    try {
      const { res, changed, goneIds } = await this.#openAndReload();
      if (!res) return;
      this.#backoffMs = BACKOFF_INITIAL_MS;
      this.emit("connection", true);
      for (const state of changed) this.#emitThread(state, false, false);
      for (const id of goneIds) this.emit("gone", `${this.agent}:${id}`);
      this.#consumeEventStream(res);
    } catch (error) {
      if (this.#closed) return;
      this.emit("connection", false, this.#redact(rawErrorText(error)));
      this.#scheduleReconnect();
    }
  }

  async #reloadState(): Promise<{ changed: ThreadState[]; goneIds: string[] }> {
    const [projectsRaw, sessionsRaw, activeRaw, here] = await Promise.all([
      this.#requestJson("GET", "/api/project"),
      this.#requestJson("GET", `/api/session?limit=${RECENT_SESSION_LIMIT}&order=desc`),
      this.#requestJson("GET", "/api/session/active"),
      // Any answer tells which folder OpenCode was started in. A new OpenCode knows no other project.
      this.#requestJson("GET", "/api/shell").catch(() => null),
    ]);

    const projects: Project[] = [];
    const byId = new Map<string, Project>();
    const byPath = new Map<string, Project>();
    for (const raw of asArray(projectsRaw)) {
      const project = parseProject(raw);
      if (!project) continue;
      projects.push(project);
      byId.set(project.id, project);
      byPath.set(normalizeDir(project.path), project);
    }

    const all = isRecord(sessionsRaw) ? asArray(sessionsRaw.data).filter(isRecord) : [];
    for (const raw of all) this.#noteParent(raw);
    const sessions = all.filter((raw) => !raw.parentID && !(isRecord(raw.time) && raw.time.archived)).slice(0, 60);
    const home = isRecord(here) && isRecord(here.location) ? asString(here.location.directory) : null;
    for (const raw of [...sessions, ...(home ? [{ location: { directory: home } }] : [])]) {
      const dir = sessionDirectory(raw);
      const pid = "projectID" in raw ? asString(raw.projectID) : null;
      if (!dir || (pid && byId.has(pid)) || byPath.has(normalizeDir(dir))) continue;
      const fallback: Project = { id: dir, name: baseName(dir), path: dir };
      projects.push(fallback);
      byPath.set(normalizeDir(dir), fallback);
    }
    this.#projects = projects;

    const activeIds = new Set(
      isRecord(activeRaw) && isRecord(activeRaw.data) ? Object.keys(activeRaw.data) : [],
    );

    const uniqueDirs = [...new Set(sessions.map(sessionDirectory).filter(Boolean))];
    const permsBySession = new Map<string, Pending[]>();
    const formsBySession = new Map<string, ParsedForm[]>();

    await Promise.all([
      ...uniqueDirs.map(async (dir) => {
        const items = await this.#fetchDataArray(
          `/api/permission/request?location[directory]=${encodeURIComponent(dir)}`,
        );
        for (const item of items) {
          if (!isRecord(item)) continue;
          const sid = asString(item.sessionID);
          const pending = parseApproval(item);
          if (!sid || !pending) continue;
          const owner = this.#ownerOf(sid, pending.id);
          const list = permsBySession.get(owner) ?? [];
          list.push(pending);
          permsBySession.set(owner, list);
        }
      }),
      ...sessions.map(async (raw) => {
        const id = asString(raw.id);
        if (!id) return;
        const items = await this.#fetchDataArray(`/api/session/${encodeURIComponent(id)}/form`);
        const forms = items.map(parseQuestionForm).filter((f): f is ParsedForm => f !== null);
        if (forms.length > 0) formsBySession.set(id, forms);
      }),
    ]);

    // A run that ended while disconnected needs its own last words, not the ones from before.
    const ended = new Map<string, string | null>();
    await Promise.all(
      sessions.map(async (raw) => {
        const id = asString(raw.id);
        const known = id ? this.#states.get(id)?.thread.status : undefined;
        if (!id || (known !== "running" && known !== "waiting") || activeIds.has(id)) return;
        ended.set(id, await this.#fetchLastReply(id).catch(() => null));
      }),
    );

    const seenIds = new Set<string>();
    const changed: ThreadState[] = [];
    for (const raw of sessions) {
      const id = asString(raw.id);
      if (!id) continue;
      seenIds.add(id);

      const dir = sessionDirectory(raw);
      const pid = asString(raw.projectID);
      const project = (pid ? byId.get(pid) : undefined) ?? (dir ? byPath.get(normalizeDir(dir)) : undefined);
      const state = this.#ensureState(id, dir, pid, nonEmpty(raw.title));

      state.thread.title = nonEmpty(raw.title) ?? state.thread.title;
      if (isRecord(raw.time) && typeof raw.time.updated === "number") {
        state.thread.updatedAt = raw.time.updated;
      }
      if (project) {
        state.thread.projectId = project.id;
        state.thread.projectName = project.name;
      }
      if (dir) state.directory = dir;

      const perms = permsBySession.get(id) ?? [];
      const forms = formsBySession.get(id) ?? [];
      state.forms.clear();
      for (const form of forms) state.forms.set(form.pending.id, form.fields);
      state.pendingQueue = [...perms, ...forms.map((f) => f.pending)];
      state.thread.pending = state.pendingQueue[0] ?? null;
      state.thread.status =
        state.pendingQueue.length > 0
          ? "waiting"
          : activeIds.has(id)
            ? "running"
            : parseOutcome(raw.outcome);
      if (ended.has(id)) {
        state.thread.lastReply = ended.get(id) ?? null;
        state.unflushedText = null;
      }
      changed.push(state);
    }

    const goneIds: string[] = [];
    for (const id of [...this.#states.keys()]) {
      if (!seenIds.has(id) && !this.#looked.has(id)) {
        this.#removeSession(id);
        goneIds.push(id);
      }
    }
    return { changed, goneIds };
  }

  async #fetchDataArray(path: string): Promise<unknown[]> {
    const res = await this.#fetch("GET", path);
    const text = await res.text();
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(this.#httpErrorMessage("GET", path, res.status, text));
    const parsed = parseJson(text);
    return isRecord(parsed) ? asArray(parsed.data) : [];
  }

  async #stopSessionShells(threadId: string): Promise<void> {
    const state = this.#states.get(threadId);
    const shellIds = new Set<string>(state?.shellIds ?? []);
    const dir = state?.directory ?? "";
    const query = dir ? `?location[directory]=${encodeURIComponent(dir)}` : "";

    const listRes = await this.#fetch("GET", `/api/shell${query}`);
    if (listRes.ok) {
      const parsed = parseJson(await listRes.text());
      const shells = isRecord(parsed) ? asArray(parsed.data) : [];
      for (const item of shells) {
        if (!isRecord(item) || item.status !== "running") continue;
        const owner = isRecord(item.metadata) ? asString(item.metadata.sessionID) : null;
        const shellId = asString(item.id);
        if (owner === threadId && shellId) shellIds.add(shellId);
      }
    }

    await Promise.all(
      [...shellIds].map(async (shellId) => {
        const path = `/api/shell/${encodeURIComponent(shellId)}${query}`;
        const del = await this.#fetch("DELETE", path);
        if (!del.ok && del.status !== 404) {
          throw new Error(this.#httpErrorMessage("DELETE", path, del.status, await del.text().catch(() => "")));
        }
        this.#unregisterShell(shellId);
      }),
    );
  }

  #handleEvent(event: Record<string, unknown>): void {
    const type = asString(event.type);
    if (!type) return;
    const data = isRecord(event.data) ? event.data : {};
    const eventDir = isRecord(event.location) ? asString(event.location.directory) ?? "" : "";

    // shell.created nests sessionID in data.info.metadata; shell.exited/deleted carry only data.id.
    if (type === "shell.created") {
      const info = isRecord(data.info) ? data.info : null;
      const shellId = info ? asString(info.id) : null;
      const sid = info && isRecord(info.metadata) ? asString(info.metadata.sessionID) : null;
      if (shellId && sid && info?.status === "running") this.#registerShell(sid, shellId);
      return;
    }
    if (type === "shell.exited" || type === "shell.deleted") {
      const shellId = asString(data.id);
      if (shellId) this.#unregisterShell(shellId);
      return;
    }

    // form.created nests sessionID inside data.form.
    if (type === "form.created") {
      const formRaw = isRecord(data.form) ? data.form : null;
      const sid = formRaw ? asString(formRaw.sessionID) : null;
      const parsed = formRaw ? parseQuestionForm(formRaw) : null;
      if (!sid || !parsed) return;
      const state = this.#ensureState(this.#ownerOf(sid, parsed.pending.id), eventDir, null, null);
      state.forms.set(parsed.pending.id, parsed.fields);
      this.#flushProgress(state);
      this.#addPending(state, parsed.pending);
      return;
    }

    const from = asString(data.sessionID);
    if (!from) return;
    if (type === "session.created") this.#noteParent({ id: from, ...data });
    const isSubagent = this.#parents.has(from);
    if (isSubagent && !/^(permission|form)\./.test(type)) return;
    const sessionID = isSubagent ? this.#ownerOf(from, asString(data.requestID) ?? asString(data.id)) : from;

    const dir = sessionDirectory(data) || eventDir;
    const projectID = asString(data.projectID);
    const title = nonEmpty(data.title);
    const state = this.#ensureState(sessionID, dir, projectID, title);

    switch (type) {
      case "session.created": {
        if (title) state.thread.title = title;
        if (dir) {
          state.directory = dir;
          const project = this.#ensureProject(projectID, dir);
          state.thread.projectId = project.id;
          state.thread.projectName = project.name;
        }
        this.#emitThread(state);
        return;
      }
      case "session.deleted":
      case "session.archived":
        this.#removeSession(sessionID);
        this.emit("gone", `${this.agent}:${sessionID}`);
        return;
      case "session.shell.started": {
        const shellId = isRecord(data.shell) ? asString(data.shell.id) : null;
        if (shellId) this.#registerShell(sessionID, shellId);
        return;
      }
      case "session.shell.ended": {
        const shellId = isRecord(data.shell) ? asString(data.shell.id) : null;
        if (shellId) this.#unregisterShell(shellId);
        return;
      }
      case "session.text.delta":
      case "session.reasoning.delta":
      case "session.tool.input.delta":
        return;
      case "session.text.ended": {
        const text = asString(data.text);
        if (!text || text.trim().length === 0) return;
        this.#flushProgress(state);
        state.unflushedText = text;
        state.thread.lastReply = text;
        if (state.thread.status !== "waiting") state.thread.status = "running";
        this.#emitThread(state);
        return;
      }
      case "session.tool.called":
        this.#flushProgress(state);
        if (state.thread.status !== "waiting") {
          state.thread.status = "running";
          this.#emitThread(state);
        }
        return;
      case "permission.asked": {
        const pending = parseApproval(data);
        if (!pending) return;
        if (this.#started.has(sessionID) && justReads(data, state.directory)) {
          this.#requestJson("POST", `/api/session/${encodeURIComponent(sessionID)}/permission/${encodeURIComponent(pending.id)}/reply`, { decision: "once" }).catch(() => {
            this.#addPending(state, pending);
          });
          return;
        }
        this.#flushProgress(state);
        this.#addPending(state, pending);
        return;
      }
      case "permission.replied": {
        const requestID = asString(data.requestID);
        if (requestID) this.#resolvePending(sessionID, requestID);
        return;
      }
      case "form.replied":
      case "form.cancelled": {
        const formID = asString(data.id);
        if (formID) this.#resolvePending(sessionID, formID);
        return;
      }
      case "session.execution.started":
        state.unflushedText = null;
        state.thread.lastError = null;
        if (state.thread.status !== "waiting") state.thread.status = "running";
        this.#emitThread(state);
        return;
      case "session.execution.succeeded":
        this.#sentLast.delete(sessionID);
        this.#finishExecution(state, "finished", null);
        return;
      case "session.execution.failed": {
        const msg = isRecord(data.error) ? nonEmpty(data.error.message) ?? "Execution failed" : "Execution failed";
        // An app that has just started may not have known its own default yet, so the check before came too early.
        const text = /variant unavailable/i.test(msg) ? this.#sentLast.get(sessionID) : undefined;
        if (text !== undefined) {
          this.#sentLast.delete(sessionID);
          void this.#repairVariant(sessionID)
            .then(() => this.#requestJson("POST", `/api/session/${encodeURIComponent(sessionID)}/prompt`, { text }))
            .catch(() => this.#finishExecution(state, "failed", this.#redact(msg)));
          return;
        }
        this.#finishExecution(state, "failed", this.#redact(msg));
        return;
      }
      case "session.execution.interrupted":
        this.#sentLast.delete(sessionID);
        this.#finishExecution(state, "stopped", null);
        return;
    }
  }

  #registerShell(sessionID: string, shellId: string): void {
    this.#shellToSession.set(shellId, sessionID);
    this.#states.get(sessionID)?.shellIds.add(shellId);
  }

  #unregisterShell(shellId: string): void {
    const sid = this.#shellToSession.get(shellId);
    this.#shellToSession.delete(shellId);
    if (sid) this.#states.get(sid)?.shellIds.delete(shellId);
  }

  #removeSession(sessionID: string): void {
    const state = this.#states.get(sessionID);
    if (state) {
      for (const shellId of state.shellIds) this.#shellToSession.delete(shellId);
    }
    this.#states.delete(sessionID);
    this.#emittedSnapshots.delete(sessionID);
  }

  #finishExecution(state: ThreadState, status: ThreadStatus, errorText: string | null): void {
    state.unflushedText = null;
    state.pendingQueue = [];
    state.forms.clear();
    state.thread.pending = null;
    state.thread.status = status;
    state.thread.lastError = errorText;
    this.#emitThread(state);
    for (const waiter of [...(this.#runWaiters.get(state.thread.id) ?? [])]) waiter.resolve();
  }

  #flushProgress(state: ThreadState): void {
    if (state.unflushedText === null) return;
    const text = state.unflushedText;
    state.unflushedText = null;
    this.emit("progress", state.thread.key, text);
  }

  #addPending(state: ThreadState, pending: Pending): void {
    const idx = state.pendingQueue.findIndex((p) => p.id === pending.id);
    if (idx >= 0) state.pendingQueue[idx] = pending;
    else state.pendingQueue.push(pending);
    state.thread.pending = state.pendingQueue[0] ?? null;
    state.thread.status = "waiting";
    this.#emitThread(state);
  }

  #resolvePending(sessionId: string, pendingId: string): void {
    const state = this.#states.get(sessionId);
    if (!state) return;
    state.forms.delete(pendingId);
    state.pendingQueue = state.pendingQueue.filter((p) => p.id !== pendingId);
    state.thread.pending = state.pendingQueue[0] ?? null;
    if (state.pendingQueue.length === 0 && state.thread.status === "waiting") {
      state.thread.status = "running";
    }
    this.#emitThread(state);
  }

  #waitForRunEnd(sessionId: string, timeoutMs: number): { promise: Promise<void>; cancel: () => void } {
    let waiter: RunWaiter;
    const promise = new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        waiter.cleanup();
        resolve();
      }, timeoutMs);
      const cleanup = () => {
        clearTimeout(timer);
        const set = this.#runWaiters.get(sessionId);
        if (set) {
          set.delete(waiter);
          if (set.size === 0) this.#runWaiters.delete(sessionId);
        }
      };
      waiter = {
        resolve: () => {
          cleanup();
          resolve();
        },
        cleanup,
      };
      const set = this.#runWaiters.get(sessionId) ?? new Set<RunWaiter>();
      set.add(waiter);
      this.#runWaiters.set(sessionId, set);
    });
    return { promise, cancel: () => waiter.cleanup() };
  }

  #ensureState(sessionId: string, dir: string, projectId: string | null, title: string | null): ThreadState {
    const existing = this.#states.get(sessionId);
    if (existing) return existing;
    const project = dir ? this.#ensureProject(projectId, dir) : this.#findProject(projectId, "");
    const state: ThreadState = {
      thread: {
        key: `${this.agent}:${sessionId}`,
        agent: this.agent,
        id: sessionId,
        title: title ?? "Untitled",
        projectId: project?.id ?? dir,
        projectName: project?.name ?? (dir ? baseName(dir) : "Unknown"),
        status: "idle",
        pending: null,
        lastReply: null,
        lastError: null,
        updatedAt: Date.now(),
      },
      directory: dir || project?.path || "",
      pendingQueue: [],
      forms: new Map(),
      shellIds: new Set(),
      unflushedText: null,
    };
    this.#states.set(sessionId, state);
    return state;
  }

  #emitThread(state: ThreadState, force = false, touchTime = true): void {
    const snapshot = threadSnapshot(state.thread);
    const prev = this.#emittedSnapshots.get(state.thread.id);
    if (!force && prev === snapshot) return;
    if (touchTime && prev !== snapshot) state.thread.updatedAt = Date.now();
    this.#emittedSnapshots.set(state.thread.id, snapshot);
    this.emit("thread", {
      ...state.thread,
      pending: state.thread.pending ? structuredClone(state.thread.pending) : null,
    });
  }

  #findProject(projectId: string | null, dir: string): Project | undefined {
    if (projectId) {
      const byId = this.#projects.find((p) => p.id === projectId);
      if (byId) return byId;
    }
    if (dir) {
      const norm = normalizeDir(dir);
      return this.#projects.find((p) => normalizeDir(p.path) === norm);
    }
    return undefined;
  }

  #ensureProject(projectId: string | null, dir: string): Project {
    const existing = this.#findProject(projectId, dir);
    if (existing) return existing;
    const project: Project = { id: dir, name: baseName(dir), path: dir };
    this.#projects.push(project);
    return project;
  }

  async #fetch(method: string, path: string, body?: unknown): Promise<Response> {
    const headers: Record<string, string> = { authorization: this.#authHeader };
    if (body !== undefined) headers["content-type"] = "application/json";
    try {
      return await fetch(`${this.#baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new Error(this.#redact(`OpenCode request ${method} ${path} failed: ${rawErrorText(error)}`));
    }
  }

  async #requestJson(method: string, path: string, body?: unknown): Promise<unknown> {
    const res = await this.#fetch(method, path, body);
    const text = await res.text();
    if (!res.ok) throw new Error(this.#httpErrorMessage(method, path, res.status, text));
    return parseJson(text);
  }

  #httpErrorMessage(method: string, path: string, status: number, raw: string): string {
    const body = this.#redact(raw); // before cutting, so that no part of a secret is left
    const parsed = parseJson(body);
    const detail = isRecord(parsed)
      ? nonEmpty(parsed.message) ?? nonEmpty(parsed.error) ?? body.trim().slice(0, 300)
      : body.trim().slice(0, 300);
    return this.#redact(`OpenCode ${method} ${path} returned HTTP ${status}${detail ? `: ${detail}` : ""}`);
  }

  #redact(text: string): string {
    let out = text;
    for (const secret of this.#secrets) out = out.split(secret).join("[redacted]");
    return out;
  }
}

function justReads(request: Record<string, unknown>, directory: string): boolean {
  const commands = asArray(request.resources);
  return (
    (request.action === "shell" || request.action === "bash") &&
    commands.length > 0 &&
    commands.every((command) => typeof command === "string" && onlyReads(command, directory))
  );
}

function threadSnapshot(t: Thread): string {
  return JSON.stringify([
    t.key, t.agent, t.id, t.title, t.projectId, t.projectName,
    t.status, t.pending, t.lastReply, t.lastError,
  ]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function parseJson(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function normalizeDir(dir: string): string {
  return dir.replace(/\/+$/, "");
}

function baseName(dir: string): string {
  const cleaned = normalizeDir(dir);
  const idx = cleaned.lastIndexOf("/");
  return idx >= 0 ? cleaned.slice(idx + 1) : cleaned;
}

function sessionDirectory(raw: Record<string, unknown>): string {
  return isRecord(raw.location) ? asString(raw.location.directory) ?? "" : "";
}

function parseProject(raw: unknown): Project | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const path = asString(raw.canonical);
  return id && path ? { id, name: nonEmpty(raw.name) ?? baseName(path), path } : null;
}

function parseOutcome(value: unknown): ThreadStatus {
  if (value === "succeeded") return "finished";
  if (value === "failed") return "failed";
  if (value === "interrupted") return "stopped";
  return "idle";
}

function parseApproval(raw: unknown): Pending | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const action = asString(raw.action);
  if (!id || !action) return null;
  // OpenCode names what "always" would save, such as "df *".
  const covers = [...new Set(asArray(raw.save).flatMap((one) => (typeof one === "string" ? one.replace(/\s*\*$/, "").trim() || "everything" : [])))];
  return { kind: "approval", id, title: formatPermissionTitle(action), detail: formatPermissionDetail(raw), ...(covers.length && { always: { scope: "project", covers } }) };
}

function formatPermissionTitle(action: string): string {
  switch (action.toLowerCase()) {
    case "shell":
    case "bash":
      return "Run a command";
    case "edit":
    case "write":
    case "patch":
    case "multiedit":
      return "Change files";
    case "read":
      return "Read files";
    case "list":
    case "glob":
    case "grep":
      return "Search files";
    case "webfetch":
    case "websearch":
      return "Access the web";
    case "external_directory":
      return "Access another folder";
    default:
      return `Allow ${action.replace(/[_-]+/g, " ")}`;
  }
}

function formatPermissionDetail(raw: Record<string, unknown>): string {
  const resources = asArray(raw.resources).filter((r): r is string => nonEmpty(r) !== null);
  const meaningful = resources.filter((r) => r.trim() !== "*");
  if (meaningful.length > 0) return meaningful.join(", ");
  if (isRecord(raw.metadata)) {
    for (const key of ["command", "filePath", "filepath", "path", "url", "pattern"]) {
      const val = nonEmpty(raw.metadata[key]);
      if (val) return val;
    }
  }
  return nonEmpty(raw.message) ?? resources.join(", ");
}

function parseQuestionForm(raw: unknown): ParsedForm | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  if (!id || !isRecord(raw.metadata) || raw.metadata.kind !== "question") return null;

  const fields: FormFieldSpec[] = [];
  const questions: Question[] = [];
  for (const fieldRaw of asArray(raw.fields)) {
    if (!isRecord(fieldRaw)) continue;
    const key = asString(fieldRaw.key);
    const type = asString(fieldRaw.type);
    if (!key || !isFormFieldType(type)) continue;

    const options: FormFieldSpec["options"] = [];
    const displayOptions: Option[] = [];
    for (const optRaw of asArray(fieldRaw.options)) {
      if (!isRecord(optRaw)) continue;
      const value = asString(optRaw.value);
      const label = asString(optRaw.label);
      if (value === null || label === null) continue;
      const description = nonEmpty(optRaw.description) ?? undefined;
      options.push({ value, label, description });
      displayOptions.push(description ? { label, description } : { label });
    }

    fields.push({ key, type, options, custom: fieldRaw.custom === true });
    questions.push({
      id: key,
      text: nonEmpty(fieldRaw.description) ?? nonEmpty(fieldRaw.title) ?? key,
      options: displayOptions,
      multiple: type === "multiselect",
    });
  }
  return { pending: { kind: "question", id, questions }, fields };
}

function isFormFieldType(value: string | null): value is FormFieldType {
  return (
    value === "string" ||
    value === "number" ||
    value === "integer" ||
    value === "boolean" ||
    value === "multiselect" ||
    value === "external"
  );
}

function buildFormAnswer(fields: FormFieldSpec[], answers: Answers): Record<string, FormValue> {
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const out: Record<string, FormValue> = {};
  for (const [key, values] of Object.entries(answers)) {
    const field = byKey.get(key);
    if (!field) throw new Error(`Unknown form field: ${key}`);
    if (values.length === 0) continue;
    if (field.type === "multiselect") {
      out[key] = values.map((v) => resolveOptionValue(field, v));
      continue;
    }
    const raw = values[0] ?? "";
    if (field.type === "string") {
      out[key] = resolveOptionValue(field, raw);
    } else if (field.type === "number" || field.type === "integer") {
      const n = Number(raw);
      const valid = raw.trim() !== "" && (field.type === "integer" ? Number.isInteger(n) : Number.isFinite(n));
      if (!valid) throw new Error(`Expected ${field.type === "integer" ? "an integer" : "a number"} for field "${key}"`);
      out[key] = n;
    } else if (field.type === "boolean") {
      const lower = raw.trim().toLowerCase();
      if (lower === "true" || lower === "yes" || lower === "1") out[key] = true;
      else if (lower === "false" || lower === "no" || lower === "0") out[key] = false;
      else throw new Error(`Expected a boolean for field "${key}"`);
    } else {
      throw new Error(`External form field "${key}" cannot be answered here`);
    }
  }
  return out;
}

function resolveOptionValue(field: FormFieldSpec, input: string): string {
  if (field.options.length === 0) return input;
  const match = field.options.find((o) => o.label === input);
  if (match) return match.value;
  if (field.custom) return input;
  throw new Error(`Invalid option "${input}" for field "${field.key}"`);
}

/** Only what was written. Thinking and tool calls are left out. */
function messageText(message: Record<string, unknown>): string {
  const blocks = asArray(message.content)
    .filter((block): block is Record<string, unknown> => isRecord(block) && block.type === "text")
    .map((block) => asString(block.text) ?? "");
  return (blocks.join("\n").trim() || (asString(message.text) ?? "")).trim();
}

function extractLastAssistantText(messages: unknown[]): string | null {
  // Newest first.
  for (const message of messages) {
    const text = isRecord(message) && message.type === "assistant" ? messageText(message) : "";
    if (text) return text;
  }
  return null;
}

function rawErrorText(error: unknown): string {
  if (error instanceof Error) {
    const cause = error.cause instanceof Error ? `: ${error.cause.message}` : "";
    return `${error.message}${cause}`;
  }
  return String(error);
}
