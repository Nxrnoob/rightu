import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { OpenCodeConnector } from "../src/connectors/opencode.ts";
import type { Project, Thread } from "../src/core/types.ts";

interface RecordedRequest {
  method: string;
  path: string;
  authorization?: string;
  body: unknown;
}

interface FakeServer {
  url: string;
  requests: RecordedRequest[];
  sseClients: Set<http.ServerResponse>;
  projects: Project[];
  sessions: Array<Record<string, unknown>>;
  permissionsBySession: Map<string, Array<Record<string, unknown>>>;
  messagesBySession: Map<string, Array<Record<string, unknown>>>;
  shells: Array<Record<string, unknown>>;
  supportsQuestions: boolean;
  failConnectStatus: number | null;
  failConnectBody: string | null;
  onRequest?: (
    req: RecordedRequest,
    res: http.ServerResponse,
    server: FakeServer,
  ) => boolean | void;
  sendEvent: (event: Record<string, unknown>) => void;
  dropStreams: () => void;
  close: () => Promise<void>;
}

const TEST_PASSWORD = "super-secret-pw/with?chars=1";
const TEST_USERNAME = "opencode";
const EXPECTED_AUTH = `Basic ${Buffer.from(`${TEST_USERNAME}:${TEST_PASSWORD}`).toString("base64")}`;

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(payload));
}

async function createFakeServer(password = TEST_PASSWORD): Promise<FakeServer> {
  const expectedAuth = `Basic ${Buffer.from(`${TEST_USERNAME}:${password}`).toString("base64")}`;
  const requests: RecordedRequest[] = [];
  const sseClients = new Set<http.ServerResponse>();
  let nextSession = 1;

  const state: FakeServer = {
    url: "",
    requests,
    sseClients,
    projects: [{ id: "proj-1", name: "demo-app", path: "/work/demo-app" }],
    sessions: [],
    permissionsBySession: new Map(),
    messagesBySession: new Map(),
    shells: [],
    supportsQuestions: false,
    failConnectStatus: null,
    failConnectBody: null,
    sendEvent(event) {
      const payload = `data: ${JSON.stringify(event)}\n\n`;
      for (const client of sseClients) {
        if (!client.destroyed) {
          client.write(payload);
        }
      }
    },
    dropStreams() {
      for (const client of [...sseClients]) {
        sseClients.delete(client);
        client.destroy();
      }
    },
    async close() {
      state.dropStreams();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };

  const httpServer = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const method = req.method ?? "GET";
    const path = url.pathname;
    const authorization = req.headers.authorization;
    const body = await readJsonBody(req);
    const recorded: RecordedRequest = { method, path, authorization, body };
    requests.push(recorded);

    if (state.onRequest?.(recorded, res, state) === true) {
      return;
    }

    if (state.failConnectStatus !== null && (path === "/api/event" || path === "/api/project")) {
      res.writeHead(state.failConnectStatus, { "content-type": "application/json" });
      res.end(state.failConnectBody ?? JSON.stringify({ error: "connect failed" }));
      return;
    }

    if (authorization !== expectedAuth) {
      sendJson(res, 401, {
        error: `Unauthorized for token ${authorization ?? ""} password ${password}`,
      });
      return;
    }

    if (method === "GET" && path === "/api/event") {
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });
      res.flushHeaders();
      sseClients.add(res);
      req.on("close", () => sseClients.delete(res));
      return;
    }

    if (method === "GET" && path === "/api/project") {
      sendJson(
        res,
        200,
        { data: state.projects.map((p) => ({ id: p.id, name: p.name, worktree: p.path })) },
      );
      return;
    }

    if (method === "GET" && path === "/api/session") {
      sendJson(res, 200, { data: state.sessions });
      return;
    }

    if (method === "POST" && path === "/api/session") {
      const id = `ses_${nextSession++}`;
      const b = (body ?? {}) as Record<string, unknown>;
      const loc = (b.location ?? {}) as Record<string, unknown>;
      const session = {
        id,
        title: b.title ?? "Untitled",
        location: { directory: loc.directory ?? "" },
        status: "idle",
      };
      state.sessions.push(session);
      sendJson(res, 200, { data: session });
      state.sendEvent({
        type: "session.created",
        location: session.location,
        data: { sessionID: id, title: session.title },
      });
      return;
    }

    const permListMatch = path.match(/^\/api\/session\/([^/]+)\/permission$/);
    if (method === "GET" && permListMatch) {
      const sid = decodeURIComponent(permListMatch[1] ?? "");
      sendJson(res, 200, { data: state.permissionsBySession.get(sid) ?? [] });
      return;
    }

    const permReplyMatch = path.match(/^\/api\/session\/([^/]+)\/permission\/([^/]+)\/reply$/);
    if (method === "POST" && permReplyMatch) {
      const sid = decodeURIComponent(permReplyMatch[1] ?? "");
      const pid = decodeURIComponent(permReplyMatch[2] ?? "");
      const list = state.permissionsBySession.get(sid) ?? [];
      state.permissionsBySession.set(
        sid,
        list.filter((p) => p.id !== pid),
      );
      sendJson(res, 200, { data: { ok: true } });
      return;
    }

    const questionReplyMatch = path.match(/^\/api\/session\/([^/]+)\/question\/([^/]+)\/reply$/);
    if (method === "POST" && questionReplyMatch) {
      if (!state.supportsQuestions) {
        sendJson(res, 404, { error: "Not found" });
        return;
      }
      sendJson(res, 200, { data: { ok: true } });
      return;
    }

    const msgListMatch = path.match(/^\/api\/session\/([^/]+)\/message$/);
    if (method === "GET" && msgListMatch) {
      const sid = decodeURIComponent(msgListMatch[1] ?? "");
      sendJson(res, 200, { data: state.messagesBySession.get(sid) ?? [] });
      return;
    }

    const promptMatch = path.match(/^\/api\/session\/([^/]+)\/prompt$/);
    if (method === "POST" && promptMatch) {
      sendJson(res, 200, { data: { ok: true } });
      return;
    }

    const interruptMatch = path.match(/^\/api\/session\/([^/]+)\/interrupt$/);
    if (method === "POST" && interruptMatch) {
      sendJson(res, 200, { data: { ok: true } });
      return;
    }

    if (method === "GET" && path === "/api/shell") {
      sendJson(res, 200, { data: state.shells });
      return;
    }

    const shellDeleteMatch = path.match(/^\/api\/shell\/([^/]+)$/);
    if (method === "DELETE" && shellDeleteMatch) {
      const shellId = decodeURIComponent(shellDeleteMatch[1] ?? "");
      state.shells = state.shells.filter((s) => s.id !== shellId);
      sendJson(res, 200, { data: { ok: true } });
      return;
    }

    sendJson(res, 404, { error: `Unhandled ${method} ${path}` });
  });

  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
  const addr = httpServer.address() as AddressInfo;
  state.url = `http://127.0.0.1:${addr.port}`;
  return state;
}

async function waitFor(pred: () => boolean, timeoutMs = 4000, label = "condition"): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (pred()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

test("first connect loads projects and sessions and emits connection + thread events", async () => {
  const server = await createFakeServer();
  server.sessions.push({
    id: "ses_existing",
    title: "Existing task",
    location: { directory: "/work/demo-app" },
    status: "finished",
  });

  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  const events: string[] = [];
  const threads: Thread[] = [];
  oc.on("connection", (up) => events.push(`conn:${up}`));
  oc.on("thread", (t) => {
    events.push(`thread:${t.id}:${t.status}`);
    threads.push(t);
  });

  try {
    await oc.connect();

    assert.equal(oc.agent, "opencode");
    assert.equal(oc.label, "OpenCode");
    assert.deepEqual(oc.projects(), [{ id: "proj-1", name: "demo-app", path: "/work/demo-app" }]);
    assert.deepEqual(events, ["conn:true", "thread:ses_existing:finished"]);
    assert.equal(threads[0]?.key, "opencode:ses_existing");
    assert.equal(threads[0]?.projectId, "proj-1");
    assert.equal(threads[0]?.projectName, "demo-app");

    assert.ok(server.requests.length >= 3);
    for (const r of server.requests) {
      assert.equal(r.authorization, EXPECTED_AUTH);
    }
  } finally {
    oc.close();
    await server.close();
  }
});

test("first connect failure rejects clearly and does not keep retrying", async () => {
  const server = await createFakeServer();
  server.failConnectStatus = 500;
  server.failConnectBody = JSON.stringify({ error: "server exploded" });

  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  let connectionEvents = 0;
  oc.on("connection", () => {
    connectionEvents += 1;
  });

  try {
    await assert.rejects(() => oc.connect(), /HTTP 500.*server exploded/);
    const countAfterReject = server.requests.length;
    await new Promise((r) => setTimeout(r, 1200));
    assert.equal(server.requests.length, countAfterReject);
    assert.equal(connectionEvents, 0);
  } finally {
    oc.close();
    await server.close();
  }
});

test("start sets ask permissions, ignores deltas, emits progress for earlier block, and deduplicates final status", async () => {
  const server = await createFakeServer();
  const oc = new OpenCodeConnector({
    url: server.url,
    password: TEST_PASSWORD,
    model: { providerID: "opencode", id: "deepseek-v4.1-flash-free" },
  });

  const progress: Array<[string, string]> = [];
  const threads: Thread[] = [];
  oc.on("progress", (key, text) => progress.push([key, text]));
  oc.on("thread", (t) => threads.push(t));

  try {
    await oc.connect();
    const sid = await oc.start({
      projectId: "proj-1",
      title: "Fix bug",
      text: "Check the file and fix it.",
    });

    const createReq = server.requests.find((r) => r.method === "POST" && r.path === "/api/session");
    assert.ok(createReq);
    assert.deepEqual(createReq.body, {
      title: "Fix bug",
      location: { directory: "/work/demo-app" },
      model: { providerID: "opencode", id: "deepseek-v4.1-flash-free" },
      permissions: [
        { action: "shell", resource: "*", effect: "ask" },
        { action: "bash", resource: "*", effect: "ask" },
      ],
    });

    server.sendEvent({ type: "session.text.delta", data: { sessionID: sid, delta: "Checking" } });
    server.sendEvent({ type: "session.text.delta", data: { sessionID: sid, delta: " now" } });
    server.sendEvent({ type: "session.reasoning.delta", data: { sessionID: sid, delta: "hmm" } });
    server.sendEvent({ type: "session.text.ended", data: { sessionID: sid, text: "Checking now." } });
    server.sendEvent({ type: "session.tool.called", data: { sessionID: sid, tool: "read" } });
    server.sendEvent({ type: "session.text.delta", data: { sessionID: sid, delta: "Fixed" } });
    server.sendEvent({ type: "session.text.ended", data: { sessionID: sid, text: "Fixed it." } });
    server.sendEvent({ type: "session.execution.succeeded", data: { sessionID: sid } });
    // Duplicate terminal event must not emit a second final thread update.
    server.sendEvent({ type: "session.execution.succeeded", data: { sessionID: sid } });

    await waitFor(
      () => threads.some((t) => t.id === sid && t.status === "finished"),
      3000,
      "finished status",
    );
    await new Promise((r) => setTimeout(r, 80));

    assert.deepEqual(progress, [[`opencode:${sid}`, "Checking now."]]);
    const finals = threads.filter((t) => t.id === sid && t.status === "finished");
    assert.equal(finals.length, 1);
    assert.equal(finals[0]?.lastReply, "Fixed it.");
    assert.equal(finals[0]?.lastError, null);
    assert.equal(await oc.lastReply(sid), "Fixed it.");
  } finally {
    oc.close();
    await server.close();
  }
});

test("approval yes and no reply once and reject", async () => {
  const server = await createFakeServer();
  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  const threads: Thread[] = [];
  oc.on("thread", (t) => threads.push(t));

  try {
    await oc.connect();
    const sid = await oc.start({ projectId: "proj-1", title: "Shell test", text: "Run echo" });

    server.sendEvent({
      type: "permission.asked",
      location: { directory: "/work/demo-app" },
      data: { id: "perm_1", sessionID: sid, action: "shell", resources: ["echo hi"] },
    });
    await waitFor(
      () => threads.some((t) => t.status === "waiting" && t.pending?.id === "perm_1"),
      3000,
      "perm_1 waiting",
    );
    const waiting1 = threads.findLast((t) => t.status === "waiting");
    assert.deepEqual(waiting1?.pending, {
      kind: "approval",
      id: "perm_1",
      title: "shell",
      detail: "echo hi",
    });

    await oc.approve(sid, "perm_1", true);

    server.sendEvent({
      type: "permission.asked",
      location: { directory: "/work/demo-app" },
      data: { id: "perm_2", sessionID: sid, action: "shell", resources: ["echo nope"] },
    });
    await waitFor(
      () => threads.some((t) => t.status === "waiting" && t.pending?.id === "perm_2"),
      3000,
      "perm_2 waiting",
    );

    await oc.approve(sid, "perm_2", false);
    server.sendEvent({ type: "session.execution.succeeded", data: { sessionID: sid } });
    await waitFor(() => threads.some((t) => t.status === "finished"), 3000, "finished after deny");

    const replies = server.requests.filter((r) => r.path.endsWith("/reply"));
    assert.equal(replies.length, 2);
    assert.equal(replies[0]?.path, `/api/session/${sid}/permission/perm_1/reply`);
    assert.deepEqual(replies[0]?.body, { decision: "once" });
    assert.equal(replies[1]?.path, `/api/session/${sid}/permission/perm_2/reply`);
    assert.deepEqual(replies[1]?.body, { decision: "reject" });
  } finally {
    oc.close();
    await server.close();
  }
});

test("stop interrupts session and deletes only that session's background shells", async () => {
  const server = await createFakeServer();
  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  const threads: Thread[] = [];
  oc.on("thread", (t) => threads.push(t));

  try {
    await oc.connect();
    const sid = await oc.start({ projectId: "proj-1", title: "Long sleep", text: "sleep 60" });
    server.shells.push(
      { id: "sh_list", sessionID: sid },
      { id: "sh_other", sessionID: "ses_someone_else" },
    );
    server.sendEvent({
      type: "shell.started",
      data: { sessionID: sid, id: "sh_event" },
    });
    await new Promise((r) => setTimeout(r, 40));

    await oc.stop(sid);
    server.sendEvent({ type: "session.execution.interrupted", data: { sessionID: sid } });
    await waitFor(() => threads.some((t) => t.status === "stopped"), 3000, "stopped status");

    const interrupted = server.requests.find(
      (r) => r.method === "POST" && r.path === `/api/session/${sid}/interrupt`,
    );
    assert.ok(interrupted);

    const deletedPaths = server.requests
      .filter((r) => r.method === "DELETE")
      .map((r) => r.path)
      .sort();
    assert.deepEqual(deletedPaths, ["/api/shell/sh_event", "/api/shell/sh_list"]);
  } finally {
    oc.close();
    await server.close();
  }
});

test("redirect interrupts, waits for run end, and then prompts in order", async () => {
  const server = await createFakeServer();
  const order: string[] = [];
  let interruptedSession = "";

  server.onRequest = (req) => {
    if (req.method === "POST" && req.path.endsWith("/interrupt")) {
      order.push("interrupt");
      interruptedSession = req.path.split("/")[3] ?? "";
      setTimeout(() => {
        order.push("event:interrupted");
        server.sendEvent({
          type: "session.execution.interrupted",
          data: { sessionID: interruptedSession },
        });
      }, 120);
    } else if (req.method === "POST" && req.path.endsWith("/prompt")) {
      const text = (req.body as { text?: string } | null)?.text ?? "";
      order.push(`prompt:${text}`);
    }
  };

  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  try {
    await oc.connect();
    const sid = await oc.start({ projectId: "proj-1", title: "Redirect test", text: "first" });
    await oc.redirect(sid, "second");

    assert.deepEqual(order, ["prompt:first", "interrupt", "event:interrupted", "prompt:second"]);
  } finally {
    oc.close();
    await server.close();
  }
});

test("dropped stream emits connection(false), reconnects with backoff, and reloads waiting permissions", async () => {
  const server = await createFakeServer();
  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  const connEvents: Array<{ up: boolean; detail?: string }> = [];
  const threads: Thread[] = [];
  oc.on("connection", (up, detail) => connEvents.push({ up, detail }));
  oc.on("thread", (t) => threads.push(t));

  try {
    await oc.connect();
    const sid = await oc.start({ projectId: "proj-1", title: "Drop test", text: "run command" });

    // Drop stream, then simulate a missed permission request arriving while disconnected.
    const dropAt = Date.now();
    server.dropStreams();
    server.permissionsBySession.set(sid, [
      { id: "perm_missed", action: "shell", resources: ["ls -la"] },
    ]);

    await waitFor(() => connEvents.some((e) => !e.up), 2000, "disconnect event");
    await waitFor(
      () => connEvents.filter((e) => e.up).length >= 2,
      3500,
      "reconnect event",
    );
    const reconnectElapsed = Date.now() - dropAt;
    assert.ok(reconnectElapsed >= 850, `expected >= 850ms backoff, got ${reconnectElapsed}ms`);

    await waitFor(
      () => threads.some((t) => t.id === sid && t.status === "waiting" && t.pending?.id === "perm_missed"),
      2000,
      "reloaded waiting permission",
    );

    const missed = threads.findLast((t) => t.id === sid && t.status === "waiting");
    assert.deepEqual(missed?.pending, {
      kind: "approval",
      id: "perm_missed",
      title: "shell",
      detail: "ls -la",
    });

    // Ensure close() stops a pending retry cleanly.
    const reqsBeforeDrop = server.requests.length;
    server.failConnectStatus = 503;
    server.dropStreams();
    await waitFor(() => connEvents.filter((e) => !e.up).length >= 2, 2000, "second drop");
    oc.close();
    const reqsAfterClose = server.requests.length;
    await new Promise((r) => setTimeout(r, 1200));
    assert.equal(server.requests.length, reqsAfterClose);
    assert.ok(reqsAfterClose >= reqsBeforeDrop);
  } finally {
    oc.close();
    await server.close();
  }
});

test("password never appears in errors, connection details, or thread lastError", async () => {
  const server = await createFakeServer();
  const encodedPw = encodeURIComponent(TEST_PASSWORD);
  const authToken = Buffer.from(`${TEST_USERNAME}:${TEST_PASSWORD}`).toString("base64");

  const assertNoSecret = (text: string | null | undefined) => {
    const s = text ?? "";
    assert.ok(!s.includes(TEST_PASSWORD), `raw password leaked in: ${s}`);
    assert.ok(!s.includes(encodedPw), `encoded password leaked in: ${s}`);
    assert.ok(!s.includes(authToken), `auth token leaked in: ${s}`);
  };

  // 1. Auth failure on first connect.
  const badOc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  server.failConnectStatus = 401;
  server.failConnectBody = JSON.stringify({
    error: `bad pw=${TEST_PASSWORD} enc=${encodedPw} tok=${authToken}`,
  });
  await assert.rejects(
    async () => badOc.connect(),
    (err: unknown) => {
      assertNoSecret(err instanceof Error ? err.message : String(err));
      return true;
    },
  );
  badOc.close();

  // 2. Runtime failure event carrying password in error message.
  server.failConnectStatus = null;
  server.failConnectBody = null;
  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  const threads: Thread[] = [];
  oc.on("thread", (t) => threads.push(t));

  try {
    await oc.connect();
    const sid = await oc.start({ projectId: "proj-1", title: "Leak test", text: "fail please" });
    server.sendEvent({
      type: "session.execution.failed",
      data: {
        sessionID: sid,
        error: { message: `boom ${TEST_PASSWORD} ${encodedPw} ${authToken}` },
      },
    });
    await waitFor(() => threads.some((t) => t.status === "failed"), 2000, "failed status");
    const failed = threads.find((t) => t.status === "failed");
    assert.ok(failed?.lastError);
    assertNoSecret(failed.lastError);
  } finally {
    oc.close();
    await server.close();
  }
});

test("answer reports unsupported when server returns 404 and works when supported; lastReply falls back to messages", async () => {
  const server = await createFakeServer();
  server.sessions.push({
    id: "ses_msg",
    title: "History test",
    location: { directory: "/work/demo-app" },
    status: "finished",
  });
  server.messagesBySession.set("ses_msg", [
    { role: "user", parts: [{ type: "text", text: "hello" }] },
    { role: "assistant", parts: [{ type: "text", text: "hi from history" }] },
  ]);

  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  try {
    await oc.connect();
    assert.equal(await oc.lastReply("ses_msg"), "hi from history");

    await assert.rejects(
      () => oc.answer("ses_msg", "q_1", { a: ["yes"] }),
      /does not support answering questions/,
    );

    server.supportsQuestions = true;
    await oc.answer("ses_msg", "q_1", { a: ["yes"] });
  } finally {
    oc.close();
    await server.close();
  }
});
