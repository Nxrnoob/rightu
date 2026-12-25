import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { OpenCodeConnector } from "../src/connectors/opencode.ts";
import type { Thread } from "../src/core/types.ts";

interface RecordedRequest {
  method: string;
  path: string;
  search: string;
  authorization?: string;
  body: unknown;
}

interface FakeServer {
  url: string;
  requests: RecordedRequest[];
  sseClients: Set<http.ServerResponse>;
  projects: Array<Record<string, unknown>>;
  sessions: Array<Record<string, unknown>>;
  active: Record<string, { type: "running" }>;
  permissionsByDir: Map<string, Array<Record<string, unknown>>>;
  formsBySession: Map<string, Array<Record<string, unknown>>>;
  messagesBySession: Map<string, Array<Record<string, unknown>>>;
  shellsByDir: Map<string, Array<Record<string, unknown>>>;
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

const REC_PROJECT_ID = "f38550857a85dba6eec490cfe77e408208455caf";
const REC_DIR = "/tmp/claude-1000/s/581174667742/scratchpad/oc/project";
const REC_SESSION_ID = "ses_d50b8cdd8ffeTg5r4z2fKj92lA";
const REC_PERM_ID = "per_2af4740cf001N7k81w3wdu4F6I";
const REC_SHELL_ID = "sh_2af4740dd001yAz5UEjC6WzCr4";
const REC_FORM_ID = "frm_2af4754c3001V6p1RMiVz2Rn3D";
const REC_MSG_ID = "msg_2af474143001c6kTCmrXHy5ejN";

// Shapes copied verbatim from reference/recording.json.
function recProject(): Record<string, unknown> {
  return {
    id: REC_PROJECT_ID,
    canonical: REC_DIR,
    vcs: "git",
    time: { created: 1798236988717, updated: 1798236988717, active: 1798236988739 },
    sandboxes: [],
  };
}

function recSession(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: REC_SESSION_ID,
    projectID: REC_PROJECT_ID,
    model: { id: "big-pickle", providerID: "opencode", variant: "default" },
    cost: 0,
    tokens: { input: 543, output: 36, reasoning: 38, cache: { read: 9728, write: 0 } },
    outcome: "succeeded",
    time: {
      created: 1798237008426,
      updated: 1798237014419,
      busy: 1798237008439,
      idle: 1798237014423,
    },
    title: "Recording",
    permissions: [
      { action: "shell", resource: "*", effect: "ask" },
      { action: "bash", resource: "*", effect: "ask" },
    ],
    location: { directory: REC_DIR },
    ...overrides,
  };
}

function recPermission(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: REC_PERM_ID,
    sessionID: REC_SESSION_ID,
    action: "shell",
    resources: ["echo hello-real"],
    save: ["echo *"],
    source: {
      type: "tool",
      messageID: "msg_2af47324f001eViE5uqPDgJMFs",
      id: "0e8aa7b5-0daa-447a-8c5e-6658a58575d2",
    },
    ...overrides,
  };
}

function recQuestionForm(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: REC_FORM_ID,
    sessionID: REC_SESSION_ID,
    title: "Questions",
    metadata: {
      kind: "question",
      tool: {
        messageID: "msg_2af4749b700120eFMMQzYF9Mjz",
        id: "58c5d8da-4d10-4617-bee0-555d1814c73f",
      },
    },
    fields: [
      {
        key: "q0",
        title: "Colour",
        description: "Which colour?",
        type: "string",
        options: [
          { value: "Red", label: "Red", description: "The color red" },
          { value: "Green", label: "Green", description: "The color green" },
          { value: "Blue", label: "Blue", description: "The color blue" },
        ],
        custom: true,
      },
    ],
    ...overrides,
  };
}

function recShell(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: REC_SHELL_ID,
    status: "running",
    command: "echo hello-real",
    cwd: REC_DIR,
    shell: "/usr/bin/bash",
    file: `/tmp/shell/${REC_SHELL_ID}.out`,
    metadata: {
      sessionID: REC_SESSION_ID,
      callID: "0e8aa7b5-0daa-447a-8c5e-6658a58575d2",
    },
    time: { started: 1798237012268 },
    pid: 849951,
    ...overrides,
  };
}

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
    projects: [recProject()],
    sessions: [],
    active: {},
    permissionsByDir: new Map(),
    formsBySession: new Map(),
    messagesBySession: new Map(),
    shellsByDir: new Map(),
    failConnectStatus: null,
    failConnectBody: null,
    sendEvent(event) {
      const payload = `data: ${JSON.stringify(event)}\n\n`;
      for (const client of sseClients) {
        if (!client.destroyed) client.write(payload);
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
    const recorded: RecordedRequest = { method, path, search: url.search, authorization, body };
    requests.push(recorded);

    if (state.onRequest?.(recorded, res, state) === true) return;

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
      const connected = {
        id: "evt_2af47320f001SlRyMO14KLn4Me",
        type: "server.connected",
        data: { stream: "11e1c7d8-ae09-4f5e-ab02-7a9f97869f4a" },
      };
      res.write(`data: ${JSON.stringify(connected)}\n\n`);
      sseClients.add(res);
      req.on("close", () => sseClients.delete(res));
      return;
    }

    // Bare array, matching recording [39].
    if (method === "GET" && path === "/api/project") {
      sendJson(res, 200, state.projects);
      return;
    }

    if (method === "GET" && path === "/api/session/active") {
      sendJson(res, 200, { data: state.active });
      return;
    }

    if (method === "GET" && path === "/api/session") {
      const limit = Number(url.searchParams.get("limit") ?? "50");
      sendJson(res, 200, {
        data: state.sessions.slice(0, limit),
        cursor: { previous: "prev_cursor", next: "next_cursor" },
      });
      return;
    }

    if (method === "POST" && path === "/api/session") {
      const b = (body ?? {}) as Record<string, unknown>;
      const loc = (b.location ?? {}) as { directory?: string };
      const id = `ses_test_${nextSession++}`;
      const session = recSession({
        id,
        title: b.title ?? "Untitled",
        permissions: b.permissions ?? [],
        location: { directory: loc.directory ?? REC_DIR },
        model: b.model ?? { id: "big-pickle", providerID: "opencode", variant: "default" },
        outcome: undefined,
      });
      delete session.outcome;
      state.sessions.unshift(session);
      sendJson(res, 200, { data: session });
      state.sendEvent({
        id: `evt_created_${id}`,
        created: Date.now(),
        type: "session.created",
        location: session.location,
        data: {
          sessionID: id,
          slug: "neon-harbor",
          version: "2.6.6",
          projectID: session.projectID,
          location: session.location,
          subpath: "",
          title: session.title,
          permissions: session.permissions,
          model: session.model,
        },
      });
      return;
    }

    if (method === "GET" && path === "/api/permission/request") {
      const dir = url.searchParams.get("location[directory]") ?? "";
      sendJson(res, 200, {
        location: { directory: dir },
        data: state.permissionsByDir.get(dir) ?? [],
      });
      return;
    }

    const permReplyMatch = path.match(/^\/api\/session\/([^/]+)\/permission\/([^/]+)\/reply$/);
    if (method === "POST" && permReplyMatch) {
      const requestID = decodeURIComponent(permReplyMatch[2] ?? "");
      for (const [dir, list] of state.permissionsByDir.entries()) {
        state.permissionsByDir.set(dir, list.filter((p) => p.id !== requestID));
      }
      res.writeHead(204);
      res.end();
      return;
    }

    const formListMatch = path.match(/^\/api\/session\/([^/]+)\/form$/);
    if (method === "GET" && formListMatch) {
      const sid = decodeURIComponent(formListMatch[1] ?? "");
      sendJson(res, 200, { data: state.formsBySession.get(sid) ?? [] });
      return;
    }

    const formGetMatch = path.match(/^\/api\/session\/([^/]+)\/form\/([^/]+)$/);
    if (method === "GET" && formGetMatch) {
      const sid = decodeURIComponent(formGetMatch[1] ?? "");
      const fid = decodeURIComponent(formGetMatch[2] ?? "");
      const found = (state.formsBySession.get(sid) ?? []).find((f) => f.id === fid);
      if (!found) {
        sendJson(res, 404, { message: "Form not found" });
        return;
      }
      sendJson(res, 200, { data: { ...found, state: { status: "pending" } } });
      return;
    }

    const formReplyMatch = path.match(/^\/api\/session\/([^/]+)\/form\/([^/]+)\/reply$/);
    if (method === "POST" && formReplyMatch) {
      const sid = decodeURIComponent(formReplyMatch[1] ?? "");
      const fid = decodeURIComponent(formReplyMatch[2] ?? "");
      const list = state.formsBySession.get(sid) ?? [];
      state.formsBySession.set(sid, list.filter((f) => f.id !== fid));
      res.writeHead(204);
      res.end();
      return;
    }

    const msgListMatch = path.match(/^\/api\/session\/([^/]+)\/message$/);
    if (method === "GET" && msgListMatch) {
      const sid = decodeURIComponent(msgListMatch[1] ?? "");
      let list = state.messagesBySession.get(sid) ?? [];
      const typeFilter = url.searchParams.get("type");
      if (typeFilter) list = list.filter((m) => m.type === typeFilter);
      const limit = Number(url.searchParams.get("limit") ?? "50");
      sendJson(res, 200, {
        data: list.slice(0, limit),
        cursor: { previous: "prev_msg", next: "next_msg" },
      });
      return;
    }

    const promptMatch = path.match(/^\/api\/session\/([^/]+)\/prompt$/);
    if (method === "POST" && promptMatch) {
      const sid = decodeURIComponent(promptMatch[1] ?? "");
      const b = (body ?? {}) as { text?: string };
      sendJson(res, 200, {
        data: {
          id: "msg_2af473232001rQcZQNTDGWdMgj",
          sessionID: sid,
          time: { created: Date.now() },
          type: "user",
          payload: { text: b.text ?? "" },
          delivery: "steer",
        },
      });
      return;
    }

    const interruptMatch = path.match(/^\/api\/session\/([^/]+)\/interrupt$/);
    if (method === "POST" && interruptMatch) {
      sendJson(res, 200, { interrupted: true });
      return;
    }

    if (method === "GET" && path === "/api/shell") {
      const dir = url.searchParams.get("location[directory]") ?? "";
      sendJson(res, 200, {
        location: { directory: dir },
        data: state.shellsByDir.get(dir) ?? [],
      });
      return;
    }

    const shellDeleteMatch = path.match(/^\/api\/shell\/([^/]+)$/);
    if (method === "DELETE" && shellDeleteMatch) {
      const shellId = decodeURIComponent(shellDeleteMatch[1] ?? "");
      const dir = url.searchParams.get("location[directory]") ?? "";
      const list = state.shellsByDir.get(dir) ?? [];
      state.shellsByDir.set(dir, list.filter((s) => s.id !== shellId));
      res.writeHead(204);
      res.end();
      return;
    }

    sendJson(res, 404, { message: `Unhandled ${method} ${path}` });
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

test("first connect loads bare projects, fallback session folders, active status, and batches permissions by directory", async () => {
  const server = await createFakeServer();
  const extraDir = "/work/unlisted-repo";
  server.projects = []; // Empty /api/project must fall back to session folders.
  server.sessions.push(
    recSession({ id: "ses_done", outcome: "succeeded" }),
    recSession({ id: "ses_done_2", outcome: "succeeded" }),
    recSession({ id: "ses_running", outcome: undefined, location: { directory: extraDir }, projectID: "missing_proj" }),
    recSession({ id: "ses_failed", outcome: "failed" }),
    recSession({ id: "ses_stopped", outcome: "interrupted" }),
  );
  delete server.sessions[2]?.outcome;
  server.active = { ses_running: { type: "running" } };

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
    assert.deepEqual(oc.projects(), [
      { id: REC_DIR, name: "project", path: REC_DIR },
      { id: extraDir, name: "unlisted-repo", path: extraDir },
    ]);
    assert.deepEqual(events, [
      "conn:true",
      "thread:ses_done:finished",
      "thread:ses_done_2:finished",
      "thread:ses_running:running",
      "thread:ses_failed:failed",
      "thread:ses_stopped:stopped",
    ]);

    const sessionListReq = server.requests.find((r) => r.method === "GET" && r.path === "/api/session");
    assert.equal(sessionListReq?.search, "?limit=50&order=desc");

    // 5 sessions across 2 directories -> only 2 permission requests total, never /session/{id}/permission.
    const permReqs = server.requests.filter((r) => r.path.includes("permission"));
    assert.equal(permReqs.length, 2);
    assert.ok(permReqs.every((r) => r.path === "/api/permission/request"));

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
  server.failConnectBody = JSON.stringify({ message: "server exploded" });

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
    model: { providerID: "opencode", id: "big-pickle" },
  });

  const progress: Array<[string, string]> = [];
  const threads: Thread[] = [];
  oc.on("progress", (key, text) => progress.push([key, text]));
  oc.on("thread", (t) => threads.push(t));

  try {
    await oc.connect();
    const sid = await oc.start({
      projectId: REC_PROJECT_ID,
      title: "Recording",
      text: "Run this shell command once: echo hello-real. Then say one short sentence.",
    });

    const createReq = server.requests.find((r) => r.method === "POST" && r.path === "/api/session");
    // The last matching rule wins, so check what each command ends up with.
    const rules = (createReq?.body as { permissions: { action: string; resource: string; effect: string }[] }).permissions;
    const verdict = (command: string) =>
      rules.findLast(({ action, resource }) => action === "shell" && new RegExp(`^${resource.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`, "s").test(command))?.effect;
    for (const command of ["cat README.md", "ls -la /repo", "git log --oneline", "rg -n search src", "find . -name x.js"]) assert.equal(verdict(command), "allow", command);
    for (const command of ["rm -rf build", "npm install x", "cat a > b", "cat /etc/passwd", "cat .env", "ls $(rm x)", "cat ../x", "git diff --output=x", "find . -delete", "find . -exec rm {} +", "rg --pre sh x", "rg x /etc"]) assert.equal(verdict(command), "ask", command);

    server.sendEvent({ type: "session.text.delta", data: { sessionID: sid, delta: "Checking" } });
    server.sendEvent({ type: "session.reasoning.delta", data: { sessionID: sid, delta: "hmm" } });
    server.sendEvent({
      type: "session.text.ended",
      location: { directory: REC_DIR },
      data: { sessionID: sid, assistantMessageID: "msg_1", ordinal: 0, text: "Checking now." },
    });
    server.sendEvent({
      type: "session.tool.called",
      location: { directory: REC_DIR },
      data: {
        sessionID: sid,
        assistantMessageID: "msg_1",
        id: "call_1",
        input: { command: "echo hello-real" },
        executed: false,
      },
    });
    server.sendEvent({
      type: "session.text.ended",
      location: { directory: REC_DIR },
      data: {
        sessionID: sid,
        assistantMessageID: REC_MSG_ID,
        ordinal: 0,
        text: 'The command printed "hello-real".',
      },
    });
    server.sendEvent({
      type: "session.execution.succeeded",
      data: { sessionID: sid },
    });
    // Duplicate terminal event must not emit a second final thread update.
    server.sendEvent({
      type: "session.execution.succeeded",
      data: { sessionID: sid },
    });

    await waitFor(() => threads.some((t) => t.id === sid && t.status === "finished"), 3000, "finished");
    await new Promise((r) => setTimeout(r, 60));

    assert.deepEqual(progress, [[`opencode:${sid}`, "Checking now."]]);
    const finals = threads.filter((t) => t.id === sid && t.status === "finished");
    assert.equal(finals.length, 1);
    assert.equal(finals[0]?.lastReply, 'The command printed "hello-real".');
    assert.equal(await oc.lastReply(sid), 'The command printed "hello-real".');
  } finally {
    oc.close();
    await server.close();
  }
});

test("approval yes/no uses real permission titles, details, requestID reply events, and 204 responses", async () => {
  const server = await createFakeServer();
  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  const threads: Thread[] = [];
  oc.on("thread", (t) => threads.push(t));

  try {
    await oc.connect();
    const sid = await oc.start({ projectId: REC_PROJECT_ID, title: "Shell test", text: "Run echo" });

    server.sendEvent({
      id: "evt_2af4740cf002dBOeZYGvYAdFAR",
      created: 1798237012175,
      type: "permission.asked",
      location: { directory: REC_DIR },
      data: recPermission({ sessionID: sid }),
    });
    await waitFor(
      () => threads.some((t) => t.status === "waiting" && t.pending?.id === REC_PERM_ID),
      3000,
      "shell approval waiting",
    );
    assert.deepEqual(threads.findLast((t) => t.status === "waiting")?.pending, {
      kind: "approval",
      id: REC_PERM_ID,
      title: "Run a command",
      detail: "echo hello-real",
    });

    await oc.approve(sid, REC_PERM_ID, true);
    server.sendEvent({
      id: "evt_2af4740dc001Gu40A8Gs8GVNkj",
      created: 1798237012188,
      type: "permission.replied",
      location: { directory: REC_DIR },
      data: { sessionID: sid, requestID: REC_PERM_ID, reply: "once" },
    });

    server.sendEvent({
      type: "permission.asked",
      location: { directory: REC_DIR },
      data: recPermission({
        id: "per_edit_1",
        sessionID: sid,
        action: "edit",
        resources: ["src/index.ts"],
      }),
    });
    await waitFor(
      () => threads.some((t) => t.status === "waiting" && t.pending?.id === "per_edit_1"),
      3000,
      "edit approval waiting",
    );
    assert.deepEqual(threads.findLast((t) => t.status === "waiting")?.pending, {
      kind: "approval",
      id: "per_edit_1",
      title: "Change files",
      detail: "src/index.ts",
    });

    await oc.approve(sid, "per_edit_1", false);
    server.sendEvent({
      type: "permission.asked",
      location: { directory: REC_DIR },
      data: recPermission({
        id: "per_other_1",
        sessionID: sid,
        action: "custom_action",
        resources: ["*"],
        metadata: { path: "secret.env" },
      }),
    });
    await waitFor(
      () => threads.some((t) => t.status === "waiting" && t.pending?.id === "per_other_1"),
      3000,
      "other approval waiting",
    );
    assert.deepEqual(threads.findLast((t) => t.status === "waiting")?.pending, {
      kind: "approval",
      id: "per_other_1",
      title: "Allow custom action",
      detail: "secret.env",
    });

    const replies = server.requests.filter((r) => r.path.endsWith("/reply"));
    assert.equal(replies.length, 2);
    assert.equal(replies[0]?.path, `/api/session/${sid}/permission/${REC_PERM_ID}/reply`);
    assert.deepEqual(replies[0]?.body, { decision: "once" });
    assert.equal(replies[1]?.path, `/api/session/${sid}/permission/per_edit_1/reply`);
    assert.equal((replies[1]?.body as { decision: string }).decision, "reject");
  } finally {
    oc.close();
    await server.close();
  }
});

test("question forms map fields, convert answer types, send option values, allow custom, and handle reply/cancel", async () => {
  const server = await createFakeServer();
  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  const threads: Thread[] = [];
  oc.on("thread", (t) => threads.push(t));

  try {
    await oc.connect();
    const sid = await oc.start({ projectId: REC_PROJECT_ID, title: "Form test", text: "Ask me" });

    // Non-question forms must be ignored.
    server.sendEvent({
      type: "form.created",
      location: { directory: REC_DIR },
      data: {
        form: recQuestionForm({ id: "frm_other", sessionID: sid, metadata: { kind: "auth" } }),
      },
    });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(threads.some((t) => t.pending?.id === "frm_other"), false);

    // Real recording question form + extra field types to test conversion.
    const richForm = recQuestionForm({
      sessionID: sid,
      fields: [
        {
          key: "q0",
          title: "Colour",
          description: "Which colour?",
          type: "string",
          options: [
            { value: "r", label: "Red", description: "The color red" },
            { value: "g", label: "Green", description: "The color green" },
          ],
          custom: true,
        },
        {
          key: "strict",
          title: "Mode",
          type: "string",
          options: [{ value: "fast", label: "Fast mode" }],
          custom: false,
        },
        {
          key: "tags",
          description: "Pick tags",
          type: "multiselect",
          options: [
            { value: "a", label: "Alpha" },
            { value: "b", label: "Beta" },
          ],
          custom: true,
        },
        { key: "ratio", title: "Ratio", type: "number" },
        { key: "count", title: "Count", type: "integer" },
        { key: "confirm", title: "Confirm", type: "boolean" },
      ],
    });
    server.sendEvent({
      id: "evt_2af4754c4001Xjiv8OC1yQLXjN",
      created: 1798237017284,
      type: "form.created",
      location: { directory: REC_DIR },
      data: { form: richForm },
    });

    await waitFor(
      () => threads.some((t) => t.status === "waiting" && t.pending?.id === REC_FORM_ID),
      3000,
      "form pending",
    );
    const pending = threads.findLast((t) => t.status === "waiting")?.pending;
    assert.equal(pending?.kind, "question");
    assert.equal(pending.questions.length, 6);
    assert.deepEqual(pending.questions[0], {
      id: "q0",
      text: "Which colour?",
      options: [
        { label: "Red", description: "The color red" },
        { label: "Green", description: "The color green" },
      ],
      multiple: false,
    });
    assert.equal(pending.questions[2]?.multiple, true);

    // Non-option answer must fail when custom is false.
    await assert.rejects(
      () => oc.answer(sid, REC_FORM_ID, { strict: ["Slow mode"] }),
      /Invalid option/,
    );

    // Valid mixed answers: label -> value, custom string, multiselect array, number, integer, boolean.
    await oc.answer(sid, REC_FORM_ID, {
      q0: ["Purple"], // custom allowed
      strict: ["Fast mode"], // label -> value "fast"
      tags: ["Alpha", "Gamma"], // label -> "a", custom -> "Gamma"
      ratio: ["2.5"],
      count: ["7"],
      confirm: ["yes"],
    });

    const replyReq = server.requests.find(
      (r) => r.method === "POST" && r.path === `/api/session/${sid}/form/${REC_FORM_ID}/reply`,
    );
    assert.deepEqual(replyReq?.body, {
      answer: {
        q0: "Purple",
        strict: "fast",
        tags: ["a", "Gamma"],
        ratio: 2.5,
        count: 7,
        confirm: true,
      },
    });

    // form.cancelled clears pending state.
    server.sendEvent({
      type: "form.created",
      location: { directory: REC_DIR },
      data: { form: recQuestionForm({ id: "frm_cancel", sessionID: sid }) },
    });
    await waitFor(() => threads.some((t) => t.pending?.id === "frm_cancel"), 2000, "frm_cancel");
    server.sendEvent({
      type: "form.cancelled",
      location: { directory: REC_DIR },
      data: { id: "frm_cancel", sessionID: sid },
    });
    await waitFor(
      () => threads.at(-1)?.id === sid && threads.at(-1)?.pending === null && threads.at(-1)?.status === "running",
      2000,
      "frm_cancel cleared",
    );

    // No legacy /question endpoint ever called.
    assert.equal(server.requests.some((r) => r.path.includes("/question")), false);
  } finally {
    oc.close();
    await server.close();
  }
});

test("stop interrupts session and deletes only that session's running shells", async () => {
  const server = await createFakeServer();
  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  const threads: Thread[] = [];
  oc.on("thread", (t) => threads.push(t));

  try {
    await oc.connect();
    const sid = await oc.start({ projectId: REC_PROJECT_ID, title: "Long sleep", text: "sleep 60" });
    server.shellsByDir.set(REC_DIR, [
      recShell({ id: "sh_list", metadata: { sessionID: sid } }),
      recShell({ id: "sh_other", metadata: { sessionID: "ses_other" } }),
    ]);

    // shell.created carries sessionID inside data.info.metadata; shell.exited carries only data.id.
    server.sendEvent({
      id: "evt_2af47412d001A4BIUZ1B97pnZY",
      created: 1798237012269,
      type: "shell.created",
      location: { directory: REC_DIR },
      data: { info: recShell({ id: "sh_live", metadata: { sessionID: sid } }) },
    });
    server.sendEvent({
      type: "shell.created",
      location: { directory: REC_DIR },
      data: { info: recShell({ id: "sh_done", metadata: { sessionID: sid } }) },
    });
    server.sendEvent({
      id: "evt_2af47412f001xglpKs58cHYGBZ",
      created: 1798237012271,
      type: "shell.exited",
      location: { directory: REC_DIR },
      data: { id: "sh_done", exit: 0, status: "exited" },
    });
    await new Promise((r) => setTimeout(r, 40));

    await oc.stop(sid);
    server.sendEvent({
      type: "session.execution.interrupted",
      data: { sessionID: sid, reason: "user" },
    });
    await waitFor(() => threads.some((t) => t.status === "stopped"), 3000, "stopped status");

    const deleted = server.requests
      .filter((r) => r.method === "DELETE")
      .map((r) => `${r.path}${r.search}`)
      .sort();
    const expectedQuery = `?location[directory]=${encodeURIComponent(REC_DIR)}`;
    assert.deepEqual(deleted, [
      `/api/shell/sh_list${expectedQuery}`,
      `/api/shell/sh_live${expectedQuery}`,
    ]);
  } finally {
    oc.close();
    await server.close();
  }
});

test("redirect interrupts, waits for run end, and then prompts in order", async () => {
  const server = await createFakeServer();
  const order: string[] = [];
  server.onRequest = (req) => {
    if (req.method === "POST" && req.path.endsWith("/interrupt")) {
      order.push("interrupt");
      const sid = req.path.split("/")[3] ?? "";
      setTimeout(() => {
        order.push("event:interrupted");
        server.sendEvent({
          type: "session.execution.interrupted",
          data: { sessionID: sid, reason: "user" },
        });
      }, 100);
    } else if (req.method === "POST" && req.path.endsWith("/prompt")) {
      const text = (req.body as { text?: string } | null)?.text ?? "";
      order.push(`prompt:${text}`);
    }
  };

  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  try {
    await oc.connect();
    const sid = await oc.start({ projectId: REC_PROJECT_ID, title: "Redirect test", text: "first" });
    await oc.redirect(sid, "second");
    assert.deepEqual(order, ["prompt:first", "interrupt", "event:interrupted", "prompt:second"]);
  } finally {
    oc.close();
    await server.close();
  }
});

test("dropped stream emits connection(false), reconnects with backoff, reloads permissions and forms, and close cancels retry", async () => {
  const server = await createFakeServer();
  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  const connEvents: Array<{ up: boolean; detail?: string }> = [];
  const threads: Thread[] = [];
  oc.on("connection", (up, detail) => connEvents.push({ up, detail }));
  oc.on("thread", (t) => threads.push(t));

  try {
    await oc.connect();
    const sid = await oc.start({ projectId: REC_PROJECT_ID, title: "Drop test", text: "run" });

    const dropAt = Date.now();
    server.dropStreams();
    server.permissionsByDir.set(REC_DIR, [recPermission({ id: "per_missed", sessionID: sid })]);
    server.formsBySession.set(sid, [recQuestionForm({ id: "frm_missed", sessionID: sid })]);

    await waitFor(() => connEvents.some((e) => !e.up), 2000, "disconnect");
    await waitFor(() => connEvents.filter((e) => e.up).length >= 2, 3500, "reconnect");
    assert.ok(Date.now() - dropAt >= 850, "expected >= 850ms reconnect backoff");

    await waitFor(
      () => threads.some((t) => t.id === sid && t.status === "waiting" && t.pending?.id === "per_missed"),
      2000,
      "reloaded permission",
    );

    // Reply to the missed permission, then send form.replied event for the reloaded form.
    server.sendEvent({
      type: "permission.replied",
      location: { directory: REC_DIR },
      data: { sessionID: sid, requestID: "per_missed", reply: "once" },
    });
    await waitFor(
      () => threads.some((t) => t.id === sid && t.pending?.id === "frm_missed"),
      2000,
      "reloaded form surfaced after permission replied",
    );
    await oc.answer(sid, "frm_missed", { q0: ["Green"] });
    const formReply = server.requests.find(
      (r) => r.method === "POST" && r.path === `/api/session/${sid}/form/frm_missed/reply`,
    );
    assert.deepEqual(formReply?.body, { answer: { q0: "Green" } });

    server.failConnectStatus = 503;
    server.dropStreams();
    await waitFor(() => connEvents.filter((e) => !e.up).length >= 2, 2000, "second drop");
    oc.close();
    const reqsAfterClose = server.requests.length;
    await new Promise((r) => setTimeout(r, 1200));
    assert.equal(server.requests.length, reqsAfterClose);
  } finally {
    oc.close();
    await server.close();
  }
});

test("password never appears in errors or lastError", async () => {
  const server = await createFakeServer();
  const encodedPw = encodeURIComponent(TEST_PASSWORD);
  const authToken = Buffer.from(`${TEST_USERNAME}:${TEST_PASSWORD}`).toString("base64");
  const assertNoSecret = (text: string | null | undefined) => {
    const s = text ?? "";
    assert.ok(!s.includes(TEST_PASSWORD));
    assert.ok(!s.includes(encodedPw));
    assert.ok(!s.includes(authToken));
  };

  const badOc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  server.failConnectStatus = 401;
  server.failConnectBody = JSON.stringify({
    message: `bad pw=${TEST_PASSWORD} enc=${encodedPw} tok=${authToken}`,
  });
  await assert.rejects(
    async () => badOc.connect(),
    (err: unknown) => {
      assertNoSecret(err instanceof Error ? err.message : String(err));
      return true;
    },
  );
  badOc.close();

  server.failConnectStatus = null;
  server.failConnectBody = null;
  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  const threads: Thread[] = [];
  oc.on("thread", (t) => threads.push(t));
  try {
    await oc.connect();
    const sid = await oc.start({ projectId: REC_PROJECT_ID, title: "Leak test", text: "fail" });
    server.sendEvent({
      type: "session.execution.failed",
      data: {
        sessionID: sid,
        error: { type: "api_error", message: `boom ${TEST_PASSWORD} ${encodedPw} ${authToken}` },
      },
    });
    await waitFor(() => threads.some((t) => t.status === "failed"), 2000, "failed");
    const failed = threads.find((t) => t.status === "failed");
    assert.ok(failed?.lastError);
    assertNoSecret(failed.lastError);
  } finally {
    oc.close();
    await server.close();
  }
});

test("lastReply reads assistant content text from descending /message endpoint", async () => {
  const server = await createFakeServer();
  server.sessions.push(recSession());
  server.messagesBySession.set(REC_SESSION_ID, [
    { id: "msg_idle", time: { created: 1798237014423 }, type: "idle" },
    {
      id: REC_MSG_ID,
      time: { created: 1798237012296, completed: 1798237014419 },
      type: "assistant",
      agent: "build",
      model: { id: "big-pickle", providerID: "opencode", variant: "default" },
      content: [
        { type: "reasoning", text: "**Responding briefly**" },
        { type: "text", text: 'The command printed "hello-real".' },
      ],
      finish: "stop",
    },
    {
      id: "msg_older",
      time: { created: 1798237008469 },
      type: "assistant",
      agent: "build",
      model: { id: "big-pickle", providerID: "opencode", variant: "default" },
      content: [{ type: "text", text: "older message" }],
      finish: "tool-calls",
    },
  ]);

  const oc = new OpenCodeConnector({ url: server.url, password: TEST_PASSWORD });
  try {
    await oc.connect();
    assert.equal(await oc.lastReply(REC_SESSION_ID), 'The command printed "hello-real".');
    const msgReq = server.requests.find((r) => r.path.endsWith("/message"));
    assert.equal(msgReq?.search, "?type=assistant&order=desc&limit=10");
  } finally {
    oc.close();
    await server.close();
  }
});
