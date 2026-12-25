import { Emitter } from "../core/emitter.ts";
import type {
  Answers,
  Connector,
  ConnectorEvents,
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

export interface OpenCodeConnectorOptions {
  url: string;
  password: string;
  username?: string;
  model?: OpenCodeModel;
}

interface ThreadState {
  thread: Thread;
  pendingQueue: Pending[];
  shellIds: Set<string>;
  /** Held back from progress until we know another block or tool call follows it. */
  unflushedText: string | null;
}

interface RunWaiter {
  resolve: () => void;
  cleanup: () => void;
}

const BACKOFF_INITIAL_MS = 1000;
const BACKOFF_MAX_MS = 30_000;
const REDIRECT_WAIT_MS = 5000;

export class OpenCodeConnector extends Emitter<ConnectorEvents> implements Connector {
  readonly agent = "opencode" as const;
  readonly label = "OpenCode";

  #baseUrl: string;
  #authHeader: string;
  #secrets: string[];
  #model?: OpenCodeModel;

  #projects: Project[] = [];
  #states = new Map<string, ThreadState>();
  #emittedSnapshots = new Map<string, string>();
  #runWaiters = new Map<string, Set<RunWaiter>>();

  #closed = false;
  #streamAbort: AbortController | null = null;
  #retryTimer: ReturnType<typeof setTimeout> | null = null;
  #backoffMs = BACKOFF_INITIAL_MS;

  constructor(options: OpenCodeConnectorOptions) {
    super();
    this.#baseUrl = options.url.replace(/\/+$/, "");
    const username = options.username ?? "opencode";
    const token = Buffer.from(`${username}:${options.password}`).toString("base64");
    this.#authHeader = `Basic ${token}`;
    this.#model = options.model;

    const secrets = [options.password, encodeURIComponent(options.password), token];
    this.#secrets = [...new Set(secrets.filter((s) => s.length > 0))].sort(
      (a, b) => b.length - a.length,
    );
  }

  async connect(): Promise<void> {
    if (this.#closed) {
      throw new Error("OpenCode connector is closed");
    }

    const res = await this.#openEventStream();
    try {
      await this.#reloadState();
    } catch (error) {
      this.#streamAbort?.abort();
      this.#streamAbort = null;
      throw error;
    }

    if (this.#closed) {
      this.#streamAbort?.abort();
      this.#streamAbort = null;
      return;
    }

    this.#backoffMs = BACKOFF_INITIAL_MS;
    this.emit("connection", true);
    for (const state of this.#states.values()) {
      this.#emitThread(state, true);
    }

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
      for (const waiter of waiters) {
        waiter.resolve();
      }
    }
    this.#runWaiters.clear();
  }

  projects(): Project[] {
    return this.#projects.map((p) => ({ ...p }));
  }

  async start(input: { projectId: string; title: string; text: string }): Promise<string> {
    const project = this.#projects.find((p) => p.id === input.projectId);
    if (!project) {
      throw new Error(`Unknown project id: ${input.projectId}`);
    }

    const body: Record<string, unknown> = {
      title: input.title,
      location: { directory: project.path },
      permissions: [
        { action: "shell", resource: "*", effect: "ask" },
        { action: "bash", resource: "*", effect: "ask" },
      ],
    };
    if (this.#model) {
      body.model = { providerID: this.#model.providerID, id: this.#model.id };
    }

    const created = unwrapData(await this.#requestJson("POST", "/api/session", body));
    const sessionId = isRecord(created) ? asString(created.id) : null;
    if (!sessionId) {
      throw new Error("OpenCode did not return a session id");
    }

    const state = this.#ensureState(sessionId, {
      title: input.title,
      projectId: project.id,
      projectName: project.name,
      status: "running",
      lastReply: null,
      lastError: null,
    });
    state.unflushedText = null;
    state.thread.status = "running";
    state.thread.lastError = null;
    this.#emitThread(state);

    try {
      await this.#requestJson("POST", `/api/session/${encodeURIComponent(sessionId)}/prompt`, {
        text: input.text,
      });
    } catch (error) {
      state.thread.status = "failed";
      state.thread.lastError = this.#errorMessage(error);
      this.#emitThread(state);
      throw error;
    }

    return sessionId;
  }

  async send(threadId: string, text: string): Promise<void> {
    await this.#requestJson("POST", `/api/session/${encodeURIComponent(threadId)}/prompt`, {
      text,
    });
    const state = this.#states.get(threadId);
    if (state && state.thread.status !== "waiting") {
      state.unflushedText = null;
      state.thread.status = "running";
      state.thread.lastError = null;
      this.#emitThread(state);
    }
  }

  async redirect(threadId: string, text: string): Promise<void> {
    const state = this.#states.get(threadId);
    const shouldWait =
      state === undefined || state.thread.status === "running" || state.thread.status === "waiting";
    const ended = shouldWait ? this.#waitForRunEnd(threadId, REDIRECT_WAIT_MS) : null;

    try {
      await this.#requestJson("POST", `/api/session/${encodeURIComponent(threadId)}/interrupt`);
    } catch (error) {
      ended?.cancel();
      throw error;
    }

    if (ended) {
      await ended.promise;
    }

    await this.send(threadId, text);
  }

  async stop(threadId: string): Promise<void> {
    await this.#requestJson("POST", `/api/session/${encodeURIComponent(threadId)}/interrupt`);
    await this.#stopSessionShells(threadId);
  }

  async approve(threadId: string, pendingId: string, allow: boolean): Promise<void> {
    await this.#requestJson(
      "POST",
      `/api/session/${encodeURIComponent(threadId)}/permission/${encodeURIComponent(pendingId)}/reply`,
      { decision: allow ? "once" : "reject" },
    );
    this.#resolvePending(threadId, pendingId);
  }

  async answer(threadId: string, pendingId: string, answers: Answers): Promise<void> {
    const res = await this.#fetch(
      "POST",
      `/api/session/${encodeURIComponent(threadId)}/question/${encodeURIComponent(pendingId)}/reply`,
      { answers },
    );
    const text = await res.text();
    if (res.status === 404 || res.status === 405 || res.status === 501) {
      throw new Error("OpenCode server does not support answering questions");
    }
    if (!res.ok) {
      throw new Error(this.#httpErrorMessage("POST", `/api/session/${threadId}/question/${pendingId}/reply`, res.status, text));
    }
    this.#resolvePending(threadId, pendingId);
  }

  async lastReply(threadId: string): Promise<string | null> {
    const state = this.#states.get(threadId);
    if (state?.thread.lastReply !== null && state?.thread.lastReply !== undefined) {
      return state.thread.lastReply;
    }

    // Fallback endpoint (not shown in reference/). Treat missing endpoint as no reply.
    const res = await this.#fetch(
      "GET",
      `/api/session/${encodeURIComponent(threadId)}/message`,
    );
    const text = await res.text();
    if (res.status === 404 || res.status === 405 || res.status === 501) {
      return null;
    }
    if (!res.ok) {
      throw new Error(this.#httpErrorMessage("GET", `/api/session/${threadId}/message`, res.status, text));
    }

    const parsed = parseJson(text);
    const reply = extractLastAssistantText(unwrapData(parsed));
    if (reply !== null && state) {
      state.thread.lastReply = reply;
      this.#emitThread(state);
    }
    return reply;
  }

  async #openEventStream(): Promise<Response> {
    this.#streamAbort?.abort();
    const ac = new AbortController();
    this.#streamAbort = ac;

    let res: Response;
    try {
      res = await fetch(`${this.#baseUrl}/api/event`, {
        method: "GET",
        headers: {
          accept: "text/event-stream",
          authorization: this.#authHeader,
        },
        signal: ac.signal,
      });
    } catch (error) {
      throw new Error(this.#redact(`Failed to connect to OpenCode event stream: ${rawErrorText(error)}`));
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(this.#httpErrorMessage("GET", "/api/event", res.status, body));
    }
    if (!res.body) {
      throw new Error("OpenCode event stream returned an empty body");
    }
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
          buffer += decoder.decode(chunk, { stream: true });
          // Normalize CRLF if a proxy or server emits it.
          buffer = buffer.replace(/\r\n/g, "\n");
          let sep: number;
          while ((sep = buffer.indexOf("\n\n")) >= 0) {
            const frame = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            const data = frame
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => (line.startsWith("data: ") ? line.slice(6) : line.slice(5)))
              .join("\n");
            if (!data) continue;
            const parsed = parseJson(data);
            if (isRecord(parsed)) {
              this.#handleEvent(parsed);
            }
          }
        }
      } catch (error) {
        if (this.#closed || (error instanceof Error && error.name === "AbortError")) {
          return;
        }
        dropReason = this.#errorMessage(error);
      }

      if (this.#closed) return;
      this.#handleDisconnect(dropReason);
    })();
  }

  #handleDisconnect(reason: string): void {
    this.emit("connection", false, this.#redact(reason));
    this.#scheduleReconnect();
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
        return;
      }
      this.#backoffMs = BACKOFF_INITIAL_MS;
      this.emit("connection", true);
      for (const state of reloaded.changed) {
        this.#emitThread(state);
      }
      for (const id of reloaded.goneIds) {
        this.emit("gone", this.#threadKey(id));
      }
      this.#consumeEventStream(res);
    } catch {
      if (!this.#closed) {
        this.#scheduleReconnect();
      }
    }
  }

  async #reloadState(): Promise<{ changed: ThreadState[]; goneIds: string[] }> {
    const [projectsRaw, sessionsRaw] = await Promise.all([
      this.#requestJson("GET", "/api/project"),
      this.#requestJson("GET", "/api/session"),
    ]);

    this.#projects = asArray(unwrapData(projectsRaw))
      .map(parseProject)
      .filter((p): p is Project => p !== null);

    const sessions = asArray(unwrapData(sessionsRaw));
    const seenIds = new Set<string>();
    const changed: ThreadState[] = [];

    await Promise.all(
      sessions.map(async (raw) => {
        if (!isRecord(raw)) return;
        const id = asString(raw.id);
        if (!id) return;
        seenIds.add(id);

        const dir = extractDirectory(raw);
        const project = this.#findProject(asString(raw.projectID) ?? asString(raw.projectId), dir);
        const existing = this.#states.get(id);
        const title = asString(raw.title) ?? existing?.thread.title ?? "Untitled";
        const rawStatus = parseStatus(raw.status ?? raw.state);
        const permissions = await this.#fetchPendingPermissions(id);
        const errorText = extractErrorText(raw.error);

        const inlineReply = extractInlineReply(raw);
        const state = this.#ensureState(id, {
          title,
          projectId: project?.id ?? dir,
          projectName: project?.name ?? (dir ? baseName(dir) : "Unknown"),
          status: rawStatus ?? existing?.thread.status ?? "idle",
          lastReply: inlineReply ?? existing?.thread.lastReply ?? null,
          lastError: errorText ? this.#redact(errorText) : existing?.thread.lastError ?? null,
        });

        state.thread.title = title;
        if (inlineReply !== null) state.thread.lastReply = inlineReply;
        if (errorText !== null) state.thread.lastError = this.#redact(errorText);
        if (project) {
          state.thread.projectId = project.id;
          state.thread.projectName = project.name;
        } else if (dir) {
          state.thread.projectId = dir;
          state.thread.projectName = baseName(dir);
        }

        // Preserve any non-approval question pending items when reloading permissions.
        const questions = state.pendingQueue.filter((item) => item.kind === "question");
        state.pendingQueue = [...permissions, ...questions];
        state.thread.pending = state.pendingQueue[0] ?? null;

        if (state.pendingQueue.length > 0) {
          state.thread.status = "waiting";
        } else if (rawStatus !== null) {
          state.thread.status = rawStatus;
        } else if (state.thread.status === "waiting") {
          state.thread.status = "running";
        }

        changed.push(state);
      }),
    );

    const goneIds: string[] = [];
    for (const id of [...this.#states.keys()]) {
      if (!seenIds.has(id)) {
        this.#states.delete(id);
        this.#emittedSnapshots.delete(id);
        goneIds.push(id);
      }
    }

    return { changed, goneIds };
  }

  async #fetchPendingPermissions(sessionId: string): Promise<Pending[]> {
    const res = await this.#fetch(
      "GET",
      `/api/session/${encodeURIComponent(sessionId)}/permission`,
    );
    const text = await res.text();
    if (res.status === 404) return [];
    if (!res.ok) {
      throw new Error(
        this.#httpErrorMessage("GET", `/api/session/${sessionId}/permission`, res.status, text),
      );
    }
    const parsed = parseJson(text);
    return asArray(unwrapData(parsed))
      .map(parseApproval)
      .filter((p): p is Pending => p !== null);
  }

  async #stopSessionShells(threadId: string): Promise<void> {
    const shellIds = new Set<string>(this.#states.get(threadId)?.shellIds ?? []);

    // GET /api/shell is unconfirmed; ignore if unsupported by the server.
    const res = await this.#fetch("GET", "/api/shell");
    if (res.ok) {
      const text = await res.text();
      for (const item of asArray(unwrapData(parseJson(text)))) {
        if (!isRecord(item)) continue;
        const owner = asString(item.sessionID) ?? asString(item.sessionId);
        const shellId = asString(item.id) ?? asString(item.shellID) ?? asString(item.shellId);
        if (owner === threadId && shellId) {
          shellIds.add(shellId);
        }
      }
    }

    await Promise.all(
      [...shellIds].map(async (shellId) => {
        const del = await this.#fetch("DELETE", `/api/shell/${encodeURIComponent(shellId)}`);
        if (!del.ok && del.status !== 404) {
          const text = await del.text().catch(() => "");
          throw new Error(this.#httpErrorMessage("DELETE", `/api/shell/${shellId}`, del.status, text));
        }
      }),
    );

    this.#states.get(threadId)?.shellIds.clear();
  }

  #handleEvent(event: Record<string, unknown>): void {
    const type = asString(event.type);
    if (!type) return;

    const data = isRecord(event.data) ? event.data : {};
    const sessionId = asString(data.sessionID) ?? asString(data.sessionId);
    if (!sessionId) return;

    const dir = isRecord(event.location) ? asString(event.location.directory) : null;
    const state = this.#ensureState(sessionId, {
      title: asString(data.title) ?? "Untitled",
      projectId: this.#findProject(null, dir)?.id ?? dir ?? "",
      projectName: this.#findProject(null, dir)?.name ?? (dir ? baseName(dir) : ""),
      status: "idle",
      lastReply: null,
      lastError: null,
    });

    this.#trackShell(state, type, data);

    switch (type) {
      case "session.created": {
        const title = asString(data.title);
        if (title) state.thread.title = title;
        if (dir) {
          const project = this.#findProject(null, dir);
          state.thread.projectId = project?.id ?? dir;
          state.thread.projectName = project?.name ?? baseName(dir);
        }
        this.#emitThread(state);
        return;
      }

      case "session.deleted":
      case "session.archived": {
        this.#states.delete(sessionId);
        this.#emittedSnapshots.delete(sessionId);
        this.emit("gone", this.#threadKey(sessionId));
        return;
      }

      case "session.text.delta":
      case "session.reasoning.delta":
        // Deltas are intentionally ignored; only completed text blocks emit progress.
        return;

      case "session.text.ended": {
        const text = asString(data.text);
        if (!text || text.trim().length === 0) return;
        this.#flushProgress(state);
        state.unflushedText = text;
        state.thread.lastReply = text;
        if (state.thread.status !== "waiting") {
          state.thread.status = "running";
        }
        this.#emitThread(state);
        return;
      }

      case "session.tool.called": {
        this.#flushProgress(state);
        if (state.thread.status !== "waiting") {
          state.thread.status = "running";
          this.#emitThread(state);
        }
        return;
      }

      case "permission.asked": {
        const pending = parseApproval(data);
        if (!pending) return;
        this.#flushProgress(state);
        this.#addPending(state, pending);
        return;
      }

      case "permission.replied": {
        const pendingId = asString(data.id) ?? asString(data.permissionID) ?? asString(data.requestID);
        if (pendingId) {
          this.#resolvePending(sessionId, pendingId);
        }
        return;
      }

      case "question.asked": {
        const pending = parseQuestionPending(data);
        if (!pending) return;
        this.#flushProgress(state);
        this.#addPending(state, pending);
        return;
      }

      case "question.replied": {
        const pendingId = asString(data.id) ?? asString(data.questionID) ?? asString(data.requestID);
        if (pendingId) {
          this.#resolvePending(sessionId, pendingId);
        }
        return;
      }

      case "session.execution.started": {
        state.unflushedText = null;
        state.thread.lastError = null;
        if (state.thread.status !== "waiting") {
          state.thread.status = "running";
        }
        this.#emitThread(state);
        return;
      }

      case "session.execution.succeeded": {
        this.#finishExecution(state, "finished", null);
        return;
      }

      case "session.execution.failed": {
        const msg = extractErrorText(data.error) ?? extractErrorText(data) ?? "Execution failed";
        this.#finishExecution(state, "failed", this.#redact(msg));
        return;
      }

      case "session.execution.interrupted": {
        this.#finishExecution(state, "stopped", null);
        return;
      }
    }
  }

  #finishExecution(
    state: ThreadState,
    status: ThreadStatus,
    errorText: string | null,
  ): void {
    state.unflushedText = null;
    state.pendingQueue = [];
    state.thread.pending = null;
    state.thread.status = status;
    state.thread.lastError = errorText;
    this.#emitThread(state);
    this.#notifyRunEnded(state.thread.id);
  }

  #flushProgress(state: ThreadState): void {
    if (state.unflushedText === null) return;
    const text = state.unflushedText;
    state.unflushedText = null;
    this.emit("progress", state.thread.key, text);
  }

  #addPending(state: ThreadState, pending: Pending): void {
    const idx = state.pendingQueue.findIndex((p) => p.id === pending.id);
    if (idx >= 0) {
      state.pendingQueue[idx] = pending;
    } else {
      state.pendingQueue.push(pending);
    }
    state.thread.pending = state.pendingQueue[0] ?? null;
    state.thread.status = "waiting";
    this.#emitThread(state);
  }

  #resolvePending(sessionId: string, pendingId: string): void {
    const state = this.#states.get(sessionId);
    if (!state) return;
    state.pendingQueue = state.pendingQueue.filter((p) => p.id !== pendingId);
    state.thread.pending = state.pendingQueue[0] ?? null;
    if (state.pendingQueue.length === 0 && state.thread.status === "waiting") {
      state.thread.status = "running";
    }
    this.#emitThread(state);
  }

  #trackShell(state: ThreadState, type: string, data: Record<string, unknown>): void {
    const shellId =
      asString(data.shellID) ??
      asString(data.shellId) ??
      (type.startsWith("shell.") ? asString(data.id) : null);
    if (!shellId) return;

    if (/ended|exited|stopped|deleted|closed|failed/.test(type)) {
      state.shellIds.delete(shellId);
    } else {
      state.shellIds.add(shellId);
    }
  }

  #waitForRunEnd(
    sessionId: string,
    timeoutMs: number,
  ): { promise: Promise<void>; cancel: () => void } {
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

  #notifyRunEnded(sessionId: string): void {
    const waiters = this.#runWaiters.get(sessionId);
    if (!waiters) return;
    for (const waiter of [...waiters]) {
      waiter.resolve();
    }
  }

  #ensureState(
    sessionId: string,
    initial: {
      title: string;
      projectId: string;
      projectName: string;
      status: ThreadStatus;
      lastReply: string | null;
      lastError: string | null;
    },
  ): ThreadState {
    const existing = this.#states.get(sessionId);
    if (existing) return existing;

    const state: ThreadState = {
      thread: {
        key: this.#threadKey(sessionId),
        agent: this.agent,
        id: sessionId,
        title: initial.title,
        projectId: initial.projectId,
        projectName: initial.projectName,
        status: initial.status,
        pending: null,
        lastReply: initial.lastReply,
        lastError: initial.lastError,
        updatedAt: Date.now(),
      },
      pendingQueue: [],
      shellIds: new Set(),
      unflushedText: null,
    };
    this.#states.set(sessionId, state);
    return state;
  }

  #emitThread(state: ThreadState, force = false): void {
    const snapshot = threadSnapshot(state.thread);
    const prev = this.#emittedSnapshots.get(state.thread.id);
    if (!force && prev === snapshot) {
      return;
    }
    if (prev !== snapshot) {
      state.thread.updatedAt = Date.now();
    }
    this.#emittedSnapshots.set(state.thread.id, snapshot);
    this.emit("thread", {
      ...state.thread,
      pending: state.thread.pending ? structuredClone(state.thread.pending) : null,
    });
  }

  #findProject(projectId: string | null, dir: string | null): Project | undefined {
    if (projectId) {
      const byId = this.#projects.find((p) => p.id === projectId);
      if (byId) return byId;
    }
    if (dir) {
      const normalized = dir.replace(/\/+$/, "");
      return this.#projects.find((p) => p.path.replace(/\/+$/, "") === normalized);
    }
    return undefined;
  }

  #threadKey(sessionId: string): string {
    return `${this.agent}:${sessionId}`;
  }

  async #fetch(method: string, path: string, body?: unknown): Promise<Response> {
    const headers: Record<string, string> = {
      authorization: this.#authHeader,
    };
    if (body !== undefined) {
      headers["content-type"] = "application/json";
    }

    try {
      return await fetch(`${this.#baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (error) {
      throw new Error(this.#redact(`OpenCode request ${method} ${path} failed: ${rawErrorText(error)}`));
    }
  }

  async #requestJson(method: string, path: string, body?: unknown): Promise<unknown> {
    const res = await this.#fetch(method, path, body);
    const text = await res.text();
    if (!res.ok) {
      throw new Error(this.#httpErrorMessage(method, path, res.status, text));
    }
    return parseJson(text);
  }

  #httpErrorMessage(method: string, path: string, status: number, body: string): string {
    const detail = extractErrorText(parseJson(body)) ?? body.trim().slice(0, 300);
    const suffix = detail ? `: ${detail}` : "";
    return this.#redact(`OpenCode ${method} ${path} returned HTTP ${status}${suffix}`);
  }

  #errorMessage(error: unknown): string {
    return this.#redact(rawErrorText(error));
  }

  #redact(text: string): string {
    let out = text;
    for (const secret of this.#secrets) {
      out = out.split(secret).join("[redacted]");
    }
    return out;
  }
}

function threadSnapshot(t: Thread): string {
  return JSON.stringify({
    key: t.key,
    agent: t.agent,
    id: t.id,
    title: t.title,
    projectId: t.projectId,
    projectName: t.projectName,
    status: t.status,
    pending: t.pending,
    lastReply: t.lastReply,
    lastError: t.lastError,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function unwrapData(value: unknown): unknown {
  if (isRecord(value) && "data" in value) {
    return value.data;
  }
  return value;
}

function parseJson(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function baseName(dir: string): string {
  const cleaned = dir.replace(/\/+$/, "");
  const idx = cleaned.lastIndexOf("/");
  return idx >= 0 ? cleaned.slice(idx + 1) : cleaned;
}

function extractDirectory(raw: Record<string, unknown>): string {
  const direct = asString(raw.directory) ?? asString(raw.worktree) ?? asString(raw.path);
  if (direct) return direct;
  if (isRecord(raw.location)) {
    return asString(raw.location.directory) ?? "";
  }
  return "";
}

function parseProject(raw: unknown): Project | null {
  if (!isRecord(raw)) return null;
  const path = extractDirectory(raw);
  const id = asString(raw.id) ?? path;
  if (!id) return null;
  const name = asString(raw.name) ?? (path ? baseName(path) : id);
  return { id, name, path };
}

function parseApproval(raw: unknown): Pending | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  if (!id) return null;

  const action = asString(raw.action) ?? asString(raw.permission) ?? asString(raw.title) ?? "Permission";
  const title = asString(raw.title) ?? action;

  let detail = "";
  if (Array.isArray(raw.resources)) {
    detail = raw.resources.filter((r): r is string => typeof r === "string").join(", ");
  } else {
    detail =
      asString(raw.resource) ??
      asString(raw.detail) ??
      asString(raw.command) ??
      (isRecord(raw.metadata) ? asString(raw.metadata.command) : null) ??
      "";
  }

  return { kind: "approval", id, title, detail };
}

function parseQuestionPending(raw: unknown): Pending | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  if (!id) return null;

  const questions: Question[] = asArray(raw.questions)
    .map((q, index): Question | null => {
      if (!isRecord(q)) return null;
      const text = asString(q.text) ?? asString(q.question);
      if (!text) return null;
      const options: Option[] = asArray(q.options)
        .map((o): Option | null => {
          if (typeof o === "string") return { label: o };
          if (!isRecord(o)) return null;
          const label = asString(o.label) ?? asString(o.value);
          if (!label) return null;
          const description = asString(o.description);
          return description ? { label, description } : { label };
        })
        .filter((o): o is Option => o !== null);

      return {
        id: asString(q.id) ?? String(index),
        text,
        options,
        multiple: q.multiple === true,
      };
    })
    .filter((q): q is Question => q !== null);

  return { kind: "question", id, questions };
}

function parseStatus(value: unknown): ThreadStatus | null {
  const raw = typeof value === "string" ? value : isRecord(value) ? asString(value.type) ?? asString(value.status) : null;
  if (!raw) return null;
  switch (raw.toLowerCase()) {
    case "running":
    case "busy":
      return "running";
    case "waiting":
      return "waiting";
    case "finished":
    case "completed":
    case "succeeded":
    case "done":
      return "finished";
    case "failed":
    case "error":
      return "failed";
    case "stopped":
    case "interrupted":
    case "cancelled":
    case "canceled":
      return "stopped";
    case "idle":
      return "idle";
    default:
      return null;
  }
}

function extractErrorText(value: unknown): string | null {
  if (typeof value === "string" && value.trim().length > 0) return value;
  if (!isRecord(value)) return null;

  const direct = asString(value.message) ?? asString(value.reason);
  if (direct && direct.trim().length > 0) return direct;

  if ("data" in value) {
    const nested = extractErrorText(value.data);
    if (nested) return nested;
  }
  if ("error" in value) {
    const nested = extractErrorText(value.error);
    if (nested) return nested;
  }
  return asString(value.name);
}

function extractInlineReply(raw: Record<string, unknown>): string | null {
  return asString(raw.lastReply) ?? asString(raw.lastMessage);
}

function extractLastAssistantText(value: unknown): string | null {
  const messages = asArray(value);
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!isRecord(msg)) continue;
    const role =
      asString(msg.role) ?? (isRecord(msg.info) ? asString(msg.info.role) : null);
    if (role !== "assistant") continue;

    const direct = asString(msg.text);
    if (direct && direct.trim().length > 0) return direct;

    const partsText = asArray(msg.parts)
      .filter((p): p is Record<string, unknown> => isRecord(p) && p.type === "text")
      .map((p) => asString(p.text) ?? "")
      .filter((t) => t.length > 0)
      .join("\n");
    if (partsText.trim().length > 0) return partsText;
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
