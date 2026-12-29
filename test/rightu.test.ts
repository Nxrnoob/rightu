import assert from "node:assert/strict";
import test from "node:test";
import { homedir } from "node:os";
import { alike, candidates, enough, HOME, mentions, type Announcement, type Decision, type Director, type Heard } from "../src/core/director.ts";
import { Emitter } from "../src/core/emitter.ts";
import { alikeSound, type Words } from "../src/core/hearing.ts";
import { join } from "../src/core/sarvam/ears.ts";
import { ENGLISH, languageFor, styleOf, type Language, type Style } from "../src/core/languages.ts";
import { Rightu, type Listening, type Speaking } from "../src/core/rightu.ts";
import type { ChatMessage } from "../src/core/sarvam/api.ts";
import type { AgentName, Answers, Connector, ConnectorEvents, Message, Project, Thread } from "../src/core/types.ts";

const PACE = { sample: 5, gap: 5, progressHold: 40, progressEvery: 100, answer: 5, retry: 5, rest: 60 };
const SHORT_PCM = Buffer.alloc(480); // 10 ms of 24 kHz mono 16-bit PCM

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(condition: () => boolean, timeoutMs = 2000, label = "condition"): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${label}`);
    }
    await sleep(5);
  }
}

async function waitIdle(rightu: Rightu, timeoutMs = 2000): Promise<void> {
  await waitFor(() => rightu.view.state === "idle", timeoutMs, "idle state");
}

/** Waits until everything announced so far has been played to the end. */
async function heardOut(rightu: Rightu, director: { announceCalls: unknown[] }, count = 1): Promise<void> {
  await waitFor(() => director.announceCalls.length >= count, 2000, "announcement");
  await sleep(30);
  await waitIdle(rightu);
}

function makeProject(id: string, name: string, path = `/repo/${name}`): Project {
  return { id, name, path };
}

function makeThread(overrides: Partial<Thread> & { id: string }): Thread {
  const agent: AgentName = overrides.agent ?? "t3code";
  return {
    key: overrides.key ?? `${agent}:${overrides.id}`,
    agent,
    id: overrides.id,
    title: overrides.title ?? `Thread ${overrides.id}`,
    projectId: overrides.projectId ?? "p1",
    projectName: overrides.projectName ?? "alpha",
    status: overrides.status ?? "running",
    pending: overrides.pending ?? null,
    lastReply: overrides.lastReply ?? null,
    lastError: overrides.lastError ?? null,
    updatedAt: overrides.updatedAt ?? Date.now(),
  };
}

function makeDecision(overrides: Partial<Decision> = {}): Decision {
  return {
    kind: "talk",
    sure: 0.95,
    thread: null,
    project: null,
    agent: null,
    all: false,
    several: false,
    orders: false,
    otherwise: "talk",
    maybe: [],
    specific: false,
    moveTo: null,
    task: true,
    model: false,
    control: null,
    now: false,
    forThread: false,
    allow: "unclear",
    picked: [],
    ownAnswer: false,
    addressed: 1,
    forRightu: null,
    complete: 1,
    ...overrides,
  };
}

class FakeEars implements Listening {
  beginCalls = 0;
  endCalls = 0;
  cancelCalls = 0;
  audioChunks = 0;
  terms: string[] = [];
  nextLanguage: Language | undefined;
  nextText = "hello";
  partial: ((text: string) => void) | null = null;
  #current: Deferred<Words> | null = null;
  #holdNext = false;

  holdNextBegin(): void {
    this.#holdNext = true;
  }

  resolveCurrent(text: string): void {
    const current = this.#current;
    this.#current = null;
    current?.resolve({ text, shown: text });
  }

  begin(partial?: (text: string) => void): Promise<Words> {
    this.partial = partial ?? null;
    this.beginCalls += 1;
    const d = deferred<Words>();
    this.#current = d;
    return d.promise;
  }

  audio(_pcm: Uint8Array): void {
    this.audioChunks += 1;
  }

  end(): void {
    this.endCalls += 1;
    if (this.#holdNext) {
      this.#holdNext = false;
      return;
    }
    const current = this.#current;
    this.#current = null;
    current?.resolve({ text: this.nextText, shown: this.nextText, ...(this.nextLanguage && { language: this.nextLanguage }) });
  }

  cancel(): void {
    this.cancelCalls += 1;
    const current = this.#current;
    this.#current = null;
    current?.resolve({ text: "", shown: "" });
  }

  setTerms(terms: string[]): void {
    this.terms = terms;
  }
}

class FakeVoice implements Speaking {
  sayCalls: string[] = [];
  languages: (string | undefined)[] = [];
  speakers: string[] = [];
  /** The voice asked for with each sentence, when it was not the usual one. */
  only: (string | undefined)[] = [];
  hushCalls = 0;
  onSay: ((text: string, audio: (pcm: Buffer) => void) => Promise<void>) | null = null;

  speakAs(speaker: string): void {
    this.speakers.push(speaker);
  }

  async say(text: string, give: (sound: Uint8Array, seconds: number) => void, language?: string, speaker?: string): Promise<void> {
    const audio = (pcm: Buffer) => give(pcm, pcm.length / 48_000);
    this.sayCalls.push(text);
    this.languages.push(language);
    this.only.push(speaker);
    if (this.onSay) {
      await this.onSay(text, audio);
      return;
    }
    audio(SHORT_PCM);
  }

  hush(): void {
    this.hushCalls += 1;
  }
}

class FakeConnector extends Emitter<ConnectorEvents> implements Connector {
  readonly agent: AgentName;
  readonly label: string;
  calls: { method: string; args: unknown[] }[] = [];
  projectList: Project[];
  nextStartId = "new-1";
  handlers: {
    start?: () => Promise<string>;
    send?: (threadId: string, text: string) => Promise<void>;
    redirect?: (threadId: string, text: string) => Promise<void>;
    stop?: (threadId: string) => Promise<void>;
    approve?: (threadId: string, pendingId: string, allow: boolean) => Promise<void>;
    answer?: (threadId: string, pendingId: string, answers: Answers) => Promise<void>;
    lastReply?: (threadId: string) => Promise<string | null>;
  } = {};

  constructor(projects: Project[] = [makeProject("p1", "alpha")], agent: AgentName = "t3code", label = "T3 Code") {
    super();
    this.agent = agent;
    this.label = label;
    this.projectList = projects;
  }

  emitConnection(up: boolean, detail?: string): void {
    this.emit("connection", up, detail);
  }

  emitThread(thread: Thread): void {
    this.emit("thread", thread);
  }

  emitGone(key: string): void {
    this.emit("gone", key);
  }

  emitProgress(key: string, text: string): void {
    this.emit("progress", key, text);
  }

  callsFor(method: string): { method: string; args: unknown[] }[] {
    return this.calls.filter((call) => call.method === method);
  }

  async connect(): Promise<void> {
    this.calls.push({ method: "connect", args: [] });
  }

  close(): void {
    this.calls.push({ method: "close", args: [] });
  }

  projects(): Project[] {
    return this.projectList;
  }

  async start(input: { projectId: string; title: string; text: string }): Promise<string> {
    this.calls.push({ method: "start", args: [input] });
    if (this.handlers.start) return this.handlers.start();
    return this.nextStartId;
  }

  async send(threadId: string, text: string, how: object = {}): Promise<void> {
    this.calls.push({ method: "send", args: [threadId, text, ...(Object.keys(how).length ? [how] : [])] });
    if (this.handlers.send) return this.handlers.send(threadId, text);
  }

  async redirect(threadId: string, text: string): Promise<void> {
    this.calls.push({ method: "redirect", args: [threadId, text] });
    if (this.handlers.redirect) return this.handlers.redirect(threadId, text);
  }

  async stop(threadId: string): Promise<void> {
    this.calls.push({ method: "stop", args: [threadId] });
    if (this.handlers.stop) return this.handlers.stop(threadId);
  }

  async approve(threadId: string, pendingId: string, allow: boolean, always = false): Promise<void> {
    this.calls.push({ method: "approve", args: [threadId, pendingId, allow, ...(always ? [true] : [])] });
    if (this.handlers.approve) return this.handlers.approve(threadId, pendingId, allow);
  }

  async answer(threadId: string, pendingId: string, answers: Answers): Promise<void> {
    this.calls.push({ method: "answer", args: [threadId, pendingId, answers] });
    if (this.handlers.answer) return this.handlers.answer(threadId, pendingId, answers);
  }

  threadMessages: Message[] = [];
  async messages(threadId: string, limit: number): Promise<Message[]> {
    this.calls.push({ method: "messages", args: [threadId, limit] });
    return this.threadMessages.slice(-limit);
  }

  async lastReply(threadId: string): Promise<string | null> {
    this.calls.push({ method: "lastReply", args: [threadId] });
    if (this.handlers.lastReply) return this.handlers.lastReply(threadId);
    return null;
  }
}

type DirectorMethods = Pick<Director, keyof Director>;

function makeDirector(): DirectorMethods & {
  understandCalls: Heard[];
  instructionCalls: string[];
  titleCalls: string[];
  announceCalls: Announcement[];
  replyCalls: string[];
  toldBefore: string;
  answerCalls: string[];
  knowsAnswer: boolean;
  parts: string[] | null;
  couldKnow: boolean;
  activeAnnouncements: number;
  maxConcurrentAnnouncements: number;
  decisionQueue: Decision[];
  defaultDecision: Decision;
  onUnderstand: ((heard: Heard) => Promise<Decision>) | null;
  onInstruction: ((text: string, history: ChatMessage[], terms: string[]) => Promise<string>) | null;
  onAnnounce: ((event: Announcement, style: Style, signal?: AbortSignal) => AsyncGenerator<string>) | null;
  onReply: ((text: string) => AsyncGenerator<string>) | null;
  nextDecision: (decision: Decision) => void;
  picked: Awaited<ReturnType<Director["pick"]>>;
} {
  const director = {
    understandCalls: [] as Heard[],
    instructionCalls: [] as string[],
    titleCalls: [] as string[],
    announceCalls: [] as Announcement[],
    replyCalls: [] as string[],
    /** What was said before, as the model that answers was told. */
    toldBefore: "",
    answerCalls: [] as string[],
    activeAnnouncements: 0,
    maxConcurrentAnnouncements: 0,
    decisionQueue: [] as Decision[],
    defaultDecision: makeDecision(),
    onUnderstand: null as ((heard: Heard) => Promise<Decision>) | null,
    onInstruction: null as ((text: string, history: ChatMessage[], terms: string[]) => Promise<string>) | null,
    onAnnounce: null as ((event: Announcement, style: Style, signal?: AbortSignal) => AsyncGenerator<string>) | null,
    onReply: null as ((text: string) => AsyncGenerator<string>) | null,
    nextDecision(decision: Decision) {
      director.decisionQueue.push(decision);
    },
    async understand(heard: Heard): Promise<Decision> {
      director.understandCalls.push(heard);
      if (director.onUnderstand) return director.onUnderstand(heard);
      return director.decisionQueue.shift() ?? director.defaultDecision;
    },
    async instruction(text: string, history: ChatMessage[], terms: string[]): Promise<string> {
      director.instructionCalls.push(text);
      if (director.onInstruction) return director.onInstruction(text, history, terms);
      return `Do: ${text}`;
    },
    async title(text: string): Promise<string> {
      director.titleCalls.push(text);
      return "Voice task";
    },
    async *announce(event: Announcement, style: Style, signal?: AbortSignal): AsyncGenerator<string> {
      director.announceCalls.push(event);
      director.activeAnnouncements += 1;
      director.maxConcurrentAnnouncements = Math.max(director.maxConcurrentAnnouncements, director.activeAnnouncements);
      try {
        if (director.onAnnounce) {
          yield* director.onAnnounce(event, style, signal);
          return;
        }
        yield `Update for ${event.thread.title} (${event.type}).`;
      } finally {
        director.activeAnnouncements -= 1;
      }
    },
    speakIn(): void {},
    picked: { named: true, model: null, effort: null } as Awaited<ReturnType<Director["pick"]>>,
    async newName(): Promise<string> {
      return "Payments fix";
    },
    pickCalls: [] as string[],
    async pick(text: string): ReturnType<Director["pick"]> {
      director.pickCalls.push(text);
      return director.picked;
    },
    brief: false,
    parts: null as string[] | null,
    async split(text: string): Promise<string[]> {
      return director.parts ?? [text];
    },
    knowsAnswer: true,
    couldKnow: true,
    async knows(): Promise<{ known: boolean; couldKnow: boolean }> {
      return { known: director.knowsAnswer, couldKnow: director.couldKnow };
    },
    async *answer(text: string): AsyncGenerator<string> {
      director.answerCalls.push(text);
      yield "Here is what it said.";
    },
    async *reply(text: string, _threads: Thread[], _focus: Thread | null, history: ChatMessage[], _style: Style, _signal?: AbortSignal): AsyncGenerator<string> {
      director.replyCalls.push(text);
      director.toldBefore = JSON.stringify(history);
      if (director.onReply) {
        yield* director.onReply(text);
        return;
      }
      yield "Here is the status.";
    },
  };
  return director;
}

function setup(options?: { also?: FakeConnector; projects?: Project[]; style?: Style; connected?: boolean }) {
  const ears = new FakeEars();
  const voice = new FakeVoice();
  const director = makeDirector();
  const connector = new FakeConnector(options?.projects ?? [makeProject("p1", "alpha")]);
  const audioChunks: Uint8Array[] = [];
  let hushEvents = 0;

  const rightu = new Rightu({
    ears,
    voice,
    director: director as unknown as Director,
    connectors: [connector, ...(options?.also ? [options.also] : [])],
    style: options?.style ?? "english",
    pace: PACE,
  });

  rightu.on("audio", (pcm) => audioChunks.push(pcm));
  rightu.on("hush", () => {
    hushEvents += 1;
  });

  if (options?.connected !== false) {
    connector.emitConnection(true);
  }

  return {
    ears,
    voice,
    director,
    connector,
    rightu,
    audioChunks,
    get hushEvents() {
      return hushEvents;
    },
  };
}

async function holdAndRelease(rightu: Rightu, ears: FakeEars, text: string, ms = 270): Promise<void> {
  ears.nextText = text;
  rightu.press();
  await sleep(ms);
  await rightu.release();
}

test("1. threads before connection(true) are never announced, waiting thread still shows as card", async () => {
  const { connector, director, rightu } = setup({ connected: false });
  const waiting = makeThread({
    id: "t1",
    status: "waiting",
    pending: { kind: "approval", id: "ap1", title: "Run tests", detail: "npm test" },
  });
  const running = makeThread({ id: "t2", status: "running" });

  connector.emitThread(waiting);
  connector.emitThread(running);
  await sleep(40);

  assert.equal(director.announceCalls.length, 0);
  assert.equal(rightu.view.card?.pending.id, "ap1");
  assert.equal(rightu.view.card?.thread.key, waiting.key);

  connector.emitConnection(true);
  await sleep(40);

  assert.equal(director.announceCalls.length, 0);
  assert.equal(rightu.view.card?.pending.id, "ap1");
  assert.equal(rightu.view.state, "idle");
});

test("2. running -> finished announced once, running -> stopped not announced, duplicate finished ignored", async () => {
  const { connector, director, rightu } = setup();
  const t1 = makeThread({ id: "t1", status: "running" });
  const t2 = makeThread({ id: "t2", status: "running" });

  connector.emitThread(t1);
  connector.emitThread(t2);

  const finished = { ...t1, status: "finished" as const, lastReply: "Done." };
  connector.emitThread(finished);
  await waitFor(() => director.announceCalls.length === 1, 2000, "finished announcement");
  await waitIdle(rightu);

  // Duplicate final thread
  connector.emitThread({ ...finished });
  // running -> stopped
  connector.emitThread({ ...t2, status: "stopped" });
  await sleep(60);

  assert.equal(director.announceCalls.length, 1);
  assert.equal(director.announceCalls[0]?.type, "finished");
  assert.equal(director.announceCalls[0]?.thread.key, t1.key);
  assert.equal(rightu.view.state, "idle");
});

test("3. new approval becomes card and focus; two approvals are announced sequentially, never concurrently", async () => {
  const { connector, director, rightu } = setup();
  const gate1 = deferred<void>();
  const gate2 = deferred<void>();
  const order: string[] = [];

  director.onAnnounce = async function* (event) {
    order.push(`start:${event.thread.id}`);
    if (event.thread.id === "t1") await gate1.promise;
    if (event.thread.id === "t2") await gate2.promise;
    yield `Approval for ${event.thread.id}`;
    order.push(`end:${event.thread.id}`);
  };

  const t1 = makeThread({
    id: "t1",
    status: "waiting",
    updatedAt: 1,
    pending: { kind: "approval", id: "ap1", title: "Delete file", detail: "rm a" },
  });
  const t2 = makeThread({
    id: "t2",
    status: "waiting",
    updatedAt: 2,
    pending: { kind: "approval", id: "ap2", title: "Install pkg", detail: "npm i" },
  });

  connector.emitThread(t1);
  await waitFor(() => order.includes("start:t1"), 2000, "t1 announcement start");
  assert.equal(rightu.view.card?.pending.id, "ap1");

  connector.emitThread(t2);
  await sleep(40);
  assert.equal(director.announceCalls.length, 1);
  assert.equal(director.maxConcurrentAnnouncements, 1);

  gate1.resolve();
  await waitFor(() => order.includes("start:t2"), 2000, "t2 announcement start");
  assert.equal(director.maxConcurrentAnnouncements, 1);

  gate2.resolve();
  await waitFor(() => rightu.view.card?.pending.id === "ap2", 2000, "second card");
  assert.equal(rightu.view.threads.find((t) => t.key === t2.key)?.focused, true);
  await waitFor(() => order.includes("end:t2"), 2000, "t2 announcement end");
  await waitIdle(rightu);

  assert.deepEqual(order, ["start:t1", "end:t1", "start:t2", "end:t2"]);
  assert.equal(director.maxConcurrentAnnouncements, 1);
});

test("4. request resolved elsewhere before its turn is not announced", async () => {
  const { connector, director, rightu } = setup();
  const gate1 = deferred<void>();

  director.onAnnounce = async function* (event) {
    if (event.thread.id === "t1") await gate1.promise;
    yield `Announcement for ${event.thread.id}`;
  };

  const t1 = makeThread({
    id: "t1",
    status: "waiting",
    pending: { kind: "approval", id: "ap1", title: "First", detail: "one" },
  });
  const t2 = makeThread({
    id: "t2",
    status: "waiting",
    pending: { kind: "approval", id: "ap2", title: "Second", detail: "two" },
  });

  connector.emitThread(t1);
  await waitFor(() => director.announceCalls.length === 1, 2000, "first announcement");
  connector.emitThread(t2);
  await sleep(20);

  // Resolve t2 elsewhere before t1 finishes
  connector.emitThread({ ...t2, status: "running", pending: null });
  gate1.resolve();

  await sleep(80);
  await waitIdle(rightu);

  assert.equal(director.announceCalls.length, 1);
  assert.equal(director.announceCalls[0]?.thread.id, "t1");
});

test("5. while holding key nothing is spoken and news waits until done", async () => {
  const { connector, director, ears, rightu, voice, audioChunks } = setup();

  rightu.press();
  const t1 = makeThread({
    id: "t1",
    status: "waiting",
    pending: { kind: "approval", id: "ap1", title: "Run build", detail: "npm run build" },
  });
  connector.emitThread(t1);
  await sleep(80);

  assert.equal(director.announceCalls.length, 0);
  assert.equal(voice.sayCalls.length, 0);
  assert.equal(audioChunks.length, 0);

  // Finish the press (total >= 250ms) with a silent-no-op talk decision
  director.nextDecision(makeDecision({ kind: "talk", addressed: 0 }));
  ears.nextText = "nevermind";
  await sleep(200);
  await rightu.release();

  await waitFor(() => director.announceCalls.length === 1, 2000, "queued announcement");
  await waitFor(() => audioChunks.length > 0, 2000, "audio after release");
  await waitIdle(rightu);
});

test("6. press() while speaking stops voice immediately and emits hush", async () => {
  const { connector, rightu, voice, ears, audioChunks } = setup();
  const t1 = makeThread({
    id: "t1",
    status: "waiting",
    pending: { kind: "approval", id: "ap1", title: "Run script", detail: "node x.js" },
  });

  // Emit a longer PCM chunk so Rightu stays in "speaking" state
  const longPcm = Buffer.alloc(480 * 20); // 200 ms
  voice.onSay = async (_text, audio) => {
    audio(longPcm);
  };

  connector.emitThread(t1);
  await waitFor(() => rightu.view.state === "speaking", 2000, "speaking state");

  const hushCallsBefore = voice.hushCalls;
  let hushEmitted = 0;
  rightu.on("hush", () => {
    hushEmitted += 1;
  });

  rightu.press();
  // Immediate synchronous assertions
  assert.equal(voice.hushCalls, hushCallsBefore + 1);
  assert.equal(hushEmitted, 1);
  assert.ok(audioChunks.length > 0);

  ears.cancel();
  rightu.cancel();
  await waitIdle(rightu);
});

test("7. approval yes approves once, unclear never approves, changed request does not approve new one", async () => {
  const { connector, director, ears, rightu } = setup();
  const t1 = makeThread({
    id: "t1",
    status: "waiting",
    pending: { kind: "approval", id: "ap1", title: "Run tests", detail: "npm test" },
  });
  connector.emitThread(t1);
  await waitFor(() => director.announceCalls.length === 1, 2000, "ap1 announced");
  await waitIdle(rightu);

  // Unclear never calls approve
  director.nextDecision(makeDecision({ kind: "approval", allow: "unclear" }));
  await holdAndRelease(rightu, ears, "hmm maybe");
  await waitIdle(rightu);
  assert.equal(connector.callsFor("approve").length, 0);

  // Yes calls approve exactly once
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  await holdAndRelease(rightu, ears, "yes allow it");
  await waitIdle(rightu);
  assert.deepEqual(connector.callsFor("approve"), [{ method: "approve", args: ["t1", "ap1", true] }]);

  // Request changed since key went down: do not approve the new request
  connector.calls = [];
  rightu.press();
  connector.emitThread({
    ...t1,
    pending: { kind: "approval", id: "ap2", title: "Delete DB", detail: "drop db" },
  });
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  ears.nextText = "yes";
  await sleep(270);
  await rightu.release();
  await waitIdle(rightu);
  assert.equal(connector.callsFor("approve").length, 0);
});

test("8. when a different request appears after key went down, answer goes to the original card request", async () => {
  const { connector, director, ears, rightu } = setup();
  const t1 = makeThread({
    id: "t1",
    status: "waiting",
    pending: { kind: "approval", id: "ap1", title: "First", detail: "one" },
  });
  const t2 = makeThread({
    id: "t2",
    status: "waiting",
    pending: { kind: "approval", id: "ap2", title: "Second", detail: "two" },
  });

  connector.emitThread(t1);
  await waitFor(() => rightu.view.card?.pending.id === "ap1", 2000, "ap1 on card");
  await heardOut(rightu, director);

  rightu.press();
  connector.emitThread(t2);
  // Even if focus moves to t2 so the live card changes while the key is held:
  rightu.focus(t2.key);
  assert.equal(rightu.view.card?.pending.id, "ap2");

  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  ears.nextText = "yes";
  await sleep(270);
  await rightu.release();
  await waitIdle(rightu);

  assert.deepEqual(connector.callsFor("approve"), [{ method: "approve", args: ["t1", "ap1", true] }]);
});

test("9. decision with sure below 0.5 never starts, sends, redirects, stops or approves", async () => {
  const { connector, director, rightu } = setup();
  const t1 = makeThread({
    id: "t1",
    status: "waiting",
    pending: { kind: "approval", id: "ap1", title: "Run cmd", detail: "ls" },
  });
  connector.emitThread(t1);
  await waitFor(() => rightu.view.card?.pending.id === "ap1", 2000, "card ready");
  await waitIdle(rightu);

  const lowDecisions: Decision[] = [
    makeDecision({ kind: "new_task", sure: 0.49 }),
    makeDecision({ kind: "follow_up", sure: 0.4, thread: t1 }),
    makeDecision({ kind: "redirect", sure: 0.49, thread: t1 }),
    makeDecision({ kind: "stop", sure: 0.49, thread: t1, all: true }),
    makeDecision({ kind: "approval", sure: 0.49, allow: "yes" }),
  ];

  for (const decision of lowDecisions) {
    director.nextDecision(decision);
    await rightu.say("do something");
    await waitIdle(rightu);
  }

  for (const method of ["start", "send", "redirect", "stop", "approve"]) {
    assert.equal(connector.callsFor(method).length, 0, `${method} should not be called`);
  }
});

test("10. follow_up with allow yes while approval is on card approves first then sends", async () => {
  const { connector, director, rightu, ears } = setup();
  const t1 = makeThread({
    id: "t1",
    status: "waiting",
    pending: { kind: "approval", id: "ap1", title: "Run build", detail: "npm run build" },
  });
  connector.emitThread(t1);
  await waitFor(() => rightu.view.card?.pending.id === "ap1", 2000, "card ready");
  await heardOut(rightu, director);

  director.nextDecision(makeDecision({ kind: "follow_up", allow: "yes", thread: t1 }));
  await holdAndRelease(rightu, ears, "yes and also run the linter");
  await waitIdle(rightu);

  const methods = connector.calls.map((c) => c.method);
  assert.deepEqual(methods, ["approve", "send"]);
  assert.deepEqual(connector.calls[0]?.args, ["t1", "ap1", true]);
  assert.equal(connector.calls[1]?.args[0], "t1");
});

test("11. new_task routes to named project, else focused thread project, else asks when multiple projects and no threads", async () => {
  const alpha = makeProject("p1", "alpha");
  const beta = makeProject("p2", "beta");

  // Multiple projects and no threads -> asks which project and starts nothing
  {
    const { connector, director, rightu } = setup({ projects: [alpha, beta] });
    director.nextDecision(makeDecision({ kind: "new_task", project: null }));
    await rightu.say("start a new task");
    await waitIdle(rightu);

    assert.equal(connector.callsFor("start").length, 0);
    assert.equal(rightu.view.said, ENGLISH.whichProject);
  }

  // Named project -> goes to named project even when focused thread is in another project
  {
    const { connector, director, rightu } = setup({ projects: [alpha, beta] });
    const t1 = makeThread({ id: "t1", projectId: alpha.id, projectName: alpha.name, status: "running" });
    connector.emitThread(t1);
    rightu.focus(t1.key);

    director.nextDecision(makeDecision({ kind: "new_task", project: beta }));
    await rightu.say("add tests in beta");
    await waitIdle(rightu);

    assert.equal(connector.callsFor("start").length, 1);
    assert.equal((connector.callsFor("start")[0]?.args[0] as { projectId: string }).projectId, beta.id);
  }

  // Without named project -> goes to focused thread's project
  {
    const { connector, director, rightu } = setup({ projects: [alpha, beta] });
    const t1 = makeThread({ id: "t1", projectId: beta.id, projectName: beta.name, status: "running" });
    connector.emitThread(t1);
    rightu.focus(t1.key);

    director.nextDecision(makeDecision({ kind: "new_task", project: null }));
    await rightu.say("add docs");
    await waitIdle(rightu);

    assert.equal(connector.callsFor("start").length, 1);
    assert.equal((connector.callsFor("start")[0]?.args[0] as { projectId: string }).projectId, beta.id);
  }
});

test("12. stop handles one running, two running ambiguous, and all = true", async () => {
  // One running thread -> stops it
  {
    const { connector, director, rightu } = setup();
    const t1 = makeThread({ id: "t1", status: "running" });
    connector.emitThread(t1);
    director.nextDecision(makeDecision({ kind: "stop" }));
    await rightu.say("stop");
    await waitIdle(rightu);

    assert.deepEqual(connector.callsFor("stop"), [{ method: "stop", args: ["t1"] }]);
  }

  // Two running, neither named nor focused -> stops nothing
  {
    const { connector, director, rightu } = setup();
    const t1 = makeThread({ id: "t1", status: "running" });
    const t2 = makeThread({ id: "t2", status: "running" });
    connector.emitThread(t1);
    connector.emitThread(t2);
    director.nextDecision(makeDecision({ kind: "stop", thread: null, all: false }));
    await rightu.say("stop");
    await waitIdle(rightu);

    assert.equal(connector.callsFor("stop").length, 0);
  }

  // Two running, all = true -> stops both
  {
    const { connector, director, rightu } = setup();
    const t1 = makeThread({ id: "t1", status: "running" });
    const t2 = makeThread({ id: "t2", status: "running" });
    connector.emitThread(t1);
    connector.emitThread(t2);
    director.nextDecision(makeDecision({ kind: "stop", all: true }));
    await rightu.say("stop everything");
    await waitIdle(rightu);

    const stopped = connector.callsFor("stop").map((c) => c.args[0]).sort();
    assert.deepEqual(stopped, ["t1", "t2"]);
  }
});

test("13. two-part question sends one answer call with both answers only after both are given", async () => {
  const { connector, director, rightu } = setup();
  const t1 = makeThread({
    id: "t1",
    status: "waiting",
    pending: {
      kind: "question",
      id: "qset1",
      questions: [
        { id: "q1", text: "Which DB?", options: [{ label: "Postgres" }, { label: "SQLite" }], multiple: false },
        { id: "q2", text: "Which ORM?", options: [{ label: "Drizzle" }, { label: "Prisma" }], multiple: false },
      ],
    },
  });

  connector.emitThread(t1);
  await waitFor(() => rightu.view.card?.question?.id === "q1", 2000, "q1 on card");
  await waitIdle(rightu);

  director.nextDecision(makeDecision({ kind: "answer", picked: ["Postgres"] }));
  await rightu.say("Postgres");
  await waitIdle(rightu);

  assert.equal(connector.callsFor("answer").length, 0);
  assert.equal(rightu.view.card?.question?.id, "q2");

  director.nextDecision(makeDecision({ kind: "answer", picked: ["Drizzle"] }));
  await rightu.say("Drizzle");
  await waitIdle(rightu);

  assert.deepEqual(connector.callsFor("answer"), [
    { method: "answer", args: ["t1", "qset1", { q1: ["Postgres"], q2: ["Drizzle"] }] },
  ]);
});

test("14. redirect calls connector.redirect and never connector.send", async () => {
  const { connector, director, rightu } = setup();
  const t1 = makeThread({ id: "t1", status: "running" });
  connector.emitThread(t1);
  rightu.focus(t1.key);

  director.nextDecision(makeDecision({ kind: "redirect", thread: t1 }));
  await rightu.say("do it with fetch instead");
  await waitIdle(rightu);

  assert.equal(connector.callsFor("redirect").length, 1);
  assert.equal(connector.callsFor("redirect")[0]?.args[0], "t1");
  assert.equal(connector.callsFor("send").length, 0);
});

test("15. talk with toRightu false says nothing and does nothing", async () => {
  const { connector, director, rightu, voice, audioChunks } = setup();
  const t1 = makeThread({ id: "t1", status: "running" });
  connector.emitThread(t1);

  director.nextDecision(makeDecision({ kind: "talk", addressed: 0 }));
  await rightu.say("pass the water");
  await waitIdle(rightu);

  assert.equal(director.replyCalls.length, 0);
  assert.equal(director.instructionCalls.length, 0);
  assert.equal(voice.sayCalls.length, 0);
  assert.equal(audioChunks.length, 0);
  assert.equal(connector.calls.length, 0);
  assert.equal(rightu.view.said, "");
});

test("16. mute(true) still shows text in view, sends no audio and does not call voice.say", async () => {
  const { connector, rightu, voice, audioChunks } = setup();
  rightu.mute(true);
  assert.equal(rightu.view.muted, true);

  const t1 = makeThread({
    id: "t1",
    status: "waiting",
    pending: { kind: "approval", id: "ap1", title: "Deploy", detail: "deploy prod" },
  });
  connector.emitThread(t1);

  await waitFor(() => rightu.view.said.includes("Thread t1"), 2000, "muted text shown in view");
  await waitIdle(rightu);

  assert.equal(voice.sayCalls.length, 0);
  assert.equal(audioChunks.length, 0);
});

test("17. press shorter than 250 ms never reaches the director", async () => {
  const { director, ears, rightu } = setup();
  await holdAndRelease(rightu, ears, "oops too short", 30);
  await waitIdle(rightu);

  assert.equal(director.understandCalls.length, 0);
  assert.equal(ears.endCalls, 0);
  assert.equal(ears.cancelCalls, 1);
});

test("18. second press while an earlier request is still running works and earlier request still completes", async () => {
  const { connector, director, ears, rightu } = setup();
  const t1 = makeThread({ id: "t1", status: "running" });
  connector.emitThread(t1);
  rightu.focus(t1.key);

  const firstSendGate = deferred<void>();
  connector.handlers.send = async (threadId, text) => {
    if (text.includes("first")) await firstSendGate.promise;
    void threadId;
  };

  director.nextDecision(makeDecision({ kind: "follow_up", thread: t1 }));
  let firstFinished = false;
  const firstRelease = holdAndRelease(rightu, ears, "first request").then(() => {
    firstFinished = true;
  });
  await waitFor(() => connector.callsFor("send").length === 1, 2000, "first send started");

  director.nextDecision(makeDecision({ kind: "follow_up", thread: t1 }));
  await holdAndRelease(rightu, ears, "second request");
  await waitFor(() => connector.callsFor("send").length === 2, 2000, "second send completed");

  assert.equal(firstFinished, false);

  firstSendGate.resolve();
  await firstRelease;
  await waitIdle(rightu);

  assert.equal(firstFinished, true);
  assert.equal(connector.callsFor("send").length, 2);
});

test("19. progress is only announced for focused thread, and not if it finishes within hold time", async () => {
  const { connector, director, rightu } = setup();
  const t1 = makeThread({ id: "t1", status: "running" });
  const t2 = makeThread({ id: "t2", status: "running" });
  connector.emitThread(t1);
  connector.emitThread(t2);
  rightu.focus(t1.key);

  // Progress for unfocused thread is ignored
  connector.emitProgress(t2.key, "working on t2");
  await sleep(80);
  assert.equal(director.announceCalls.length, 0);

  // Progress for focused thread is dropped if thread finishes within hold time
  connector.emitProgress(t1.key, "almost done");
  await sleep(10);
  connector.emitThread({ ...t1, status: "finished" });
  await waitFor(() => director.announceCalls.length >= 1, 2000, "finished announcement");
  await sleep(80);
  await waitIdle(rightu);
  assert.equal(director.announceCalls.filter((a) => a.type === "progress").length, 0);
  assert.equal(director.announceCalls.filter((a) => a.type === "finished").length, 1);

  // Progress for focused thread that stays running IS announced
  connector.emitThread(t2);
  rightu.focus(t2.key);
  connector.emitProgress(t2.key, "still running tests");
  await waitFor(() => director.announceCalls.some((a) => a.type === "progress"), 2000, "progress announcement");
  await waitIdle(rightu);

  const progress = director.announceCalls.find((a) => a.type === "progress");
  assert.equal(progress?.thread.key, t2.key);
});

test("20. error from connector or director shows in view.problem and state returns to idle", async () => {
  // Connector error
  {
    const { connector, director, rightu } = setup();
    const t1 = makeThread({ id: "t1", status: "running" });
    connector.emitThread(t1);
    rightu.focus(t1.key);

    connector.handlers.send = async () => {
      throw new Error("connector boom");
    };
    director.nextDecision(makeDecision({ kind: "follow_up", thread: t1 }));
    await rightu.say("try sending");
    await waitIdle(rightu);

    assert.equal(rightu.view.problem, "connector boom");
    assert.equal(rightu.view.state, "idle");
  }

  // Director error
  {
    const { director, rightu } = setup();
    director.onUnderstand = async () => {
      throw new Error("director boom");
    };
    await rightu.say("what is up");
    await waitIdle(rightu);

    assert.equal(rightu.view.problem, "director boom");
    assert.equal(rightu.view.state, "idle");
  }
});

test("107. a permission that was answered is not told again when the thread is done", async () => {
  const { connector, director, ears, rightu } = setup();
  const t1 = makeThread({ id: "t1", status: "waiting", pending: { kind: "approval", id: "ap1", title: "Run a command", detail: "npm test" } });
  connector.emitThread(t1);
  await heardOut(rightu, director);
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  await holdAndRelease(rightu, ears, "yes");
  connector.emitThread({ ...t1, pending: null, status: "running" });
  connector.emitThread({ ...t1, pending: null, status: "finished", lastReply: "All good." });
  await waitFor(() => director.announceCalls.length === 2, 2000, "finished announced");
  const done = director.announceCalls[1]!;
  assert.equal(done.type === "finished" && done.told, undefined);
  await waitIdle(rightu);
});

test("108. a very short report is not filled up, and a longer one is not cut", () => {
  assert.deepEqual(["All tests pass.", "Fixed webhook.ts\n- 34 tests pass", ""].map(enough), [1, 2, 1]);
  for (const bad of ["The page is ready. I did not run the tests.", "All 12 tests pass, but I could not reach the database.", "Done. Delete the old files?", "I couldn't open it."]) assert.equal(enough(bad), 5, bad);
  assert.equal(enough("Added a toggle in the header and 14 updated components, but the settings page still flashes white, and should the print view stay light?"), 5);
});

test("21. after everything, view.state ends at idle", async () => {
  const { connector, director, ears, rightu } = setup();
  const t1 = makeThread({
    id: "t1",
    status: "waiting",
    pending: { kind: "approval", id: "ap1", title: "Run lint", detail: "npm run lint" },
  });

  connector.emitThread(t1);
  await waitFor(() => director.announceCalls.length === 1, 2000, "approval announced");

  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  await holdAndRelease(rightu, ears, "yes");

  connector.emitThread({ ...t1, pending: null, status: "running" });
  connector.emitThread({ ...t1, pending: null, status: "finished", lastReply: "All good." });
  await waitFor(() => director.announceCalls.some((a) => a.type === "finished"), 2000, "finished announced");

  await waitIdle(rightu);
  assert.equal(rightu.view.state, "idle");
});

// --- Found in review. Each of these once did something the user had not asked for. ---

const waiting = (id: string, pendingId: string, title = `Thread ${id}`) =>
  makeThread({ id, title, status: "waiting", pending: { kind: "approval", id: pendingId, title: "Run a command", detail: `rm ${pendingId}` } });

test("22. pressing the key while news is queued never moves the yes to an unheard request", async () => {
  const { connector, director, rightu, ears, voice } = setup();
  voice.onSay = async (_text, audio) => {
    audio(Buffer.alloc(48_000 * 2)); // still talking about A when the key goes down
  };
  const a = makeThread({ id: "a", status: "running" });
  connector.emitThread(a);
  connector.emitThread({ ...a, status: "finished", lastReply: "Done. Should I run the tests?" });
  await waitFor(() => rightu.view.state === "speaking", 2000, "news about A");
  connector.emitThread(waiting("b", "ap-b"));
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  await holdAndRelease(rightu, ears, "yes");
  assert.equal(connector.callsFor("approve").length, 0);
  rightu.close();
});

test("23. naming another waiting thread never approves the one on screen", async () => {
  const { connector, director, rightu, ears } = setup();
  const login = waiting("login", "ap-login");
  const payments = waiting("payments", "ap-pay");
  connector.emitThread(payments);
  connector.emitThread(login);
  await waitFor(() => director.announceCalls.length === 2, 2000, "both announced");
  await waitIdle(rightu);
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes", thread: payments }));
  await holdAndRelease(rightu, ears, "allow the payments one");
  assert.equal(connector.callsFor("approve").length, 0);
  assert.equal(director.announceCalls.at(-1)?.thread.id, "payments");
  await waitIdle(rightu);
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  await holdAndRelease(rightu, ears, "yes");
  assert.deepEqual(connector.callsFor("approve")[0]?.args, ["payments", "ap-pay", true]);
});

test("24. typed text can never approve anything", async () => {
  const { connector, director, rightu } = setup();
  connector.emitThread(waiting("a", "ap-a"));
  await waitFor(() => director.announceCalls.length === 1, 2000, "announced");
  await waitIdle(rightu);
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  await rightu.say("yes");
  assert.equal(connector.callsFor("approve").length, 0);
});

test("25. stop also drops work that was still being written down", async () => {
  const { connector, director, rightu, ears } = setup();
  const a = makeThread({ id: "a", status: "running" });
  connector.emitThread(a);
  rightu.focus(a.key);
  const gate = deferred<string>();
  director.onInstruction = () => gate.promise;
  director.nextDecision(makeDecision({ kind: "follow_up" }));
  const first = holdAndRelease(rightu, ears, "also add tests");
  await waitFor(() => director.instructionCalls.length === 1, 2000, "writing");
  director.nextDecision(makeDecision({ kind: "stop" }));
  await holdAndRelease(rightu, ears, "stop");
  gate.resolve("Add tests");
  await first;
  await sleep(20);
  assert.equal(connector.callsFor("stop").length, 1);
  assert.equal(connector.callsFor("send").length, 0);
});

test("26. a thread created just as stop is said is stopped too", async () => {
  const { connector, director, rightu, ears } = setup();
  const gate = deferred<string>();
  connector.handlers.start = () => gate.promise;
  director.nextDecision(makeDecision({ kind: "new_task" }));
  const first = holdAndRelease(rightu, ears, "add dark mode");
  await waitFor(() => connector.callsFor("start").length === 1, 2000, "start");
  director.nextDecision(makeDecision({ kind: "stop" }));
  await holdAndRelease(rightu, ears, "stop");
  gate.resolve("late");
  await first;
  await waitFor(() => connector.callsFor("stop").length === 1, 2000, "stop of the late thread");
  assert.deepEqual(connector.callsFor("stop")[0]?.args, ["late"]);
});

test("27. an answer that fails to arrive can be given again", async () => {
  const { connector, rightu } = setup();
  const thread = makeThread({ id: "q", status: "waiting", pending: { kind: "question", id: "q1", questions: [{ id: "one", text: "Which?", options: [{ label: "A" }, { label: "B" }], multiple: false }] } });
  connector.emitThread(thread);
  await waitFor(() => rightu.view.card !== null, 2000, "card");
  connector.handlers.answer = async () => {
    throw new Error("T3 Code is not connected");
  };
  await rightu.pick(thread.key, "q1", ["A"]);
  assert.match(rightu.view.problem ?? "", /not connected/);
  assert.equal(rightu.view.card?.question?.id, "one");
  delete connector.handlers.answer;
  await rightu.pick(thread.key, "q1", ["A"]);
  assert.equal(connector.callsFor("answer").length, 2);
});

test("28. news cut off before its first word is told again afterwards", async () => {
  const { connector, director, rightu, ears } = setup();
  const gate = deferred<void>();
  let calls = 0;
  director.onAnnounce = async function* () {
    if (++calls === 1) await gate.promise;
    yield "Clean build wants to delete a folder.";
  };
  connector.emitThread(waiting("a", "ap-a"));
  await waitFor(() => calls === 1, 2000, "first try");
  director.nextDecision(makeDecision({ kind: "status" }));
  const turn = holdAndRelease(rightu, ears, "what's going on?");
  gate.resolve();
  await turn;
  await waitFor(() => calls === 2, 2000, "second try");
});

test("29. a failure after saying okay is said aloud", async () => {
  const { connector, director, rightu, ears, voice } = setup();
  const a = makeThread({ id: "a", status: "running" });
  connector.emitThread(a);
  rightu.focus(a.key);
  connector.handlers.send = async () => {
    throw new Error("T3 Code did not answer");
  };
  director.nextDecision(makeDecision({ kind: "follow_up" }));
  await holdAndRelease(rightu, ears, "also add tests");
  assert.equal(voice.sayCalls.at(-1), ENGLISH.failed);
  await waitIdle(rightu);
});

test("30. a new task goes to the main app unless another is named, even if something waits elsewhere", async () => {
  const t3 = new FakeConnector([makeProject("shop", "shop-app", "/w/shop")], "t3code", "T3 Code");
  const oc = new FakeConnector([makeProject("oc-shop", "shop-app", "/w/shop"), makeProject("oc-blog", "blog", "/w/blog")], "opencode", "OpenCode");
  const director = makeDirector();
  const ears = new FakeEars();
  const rightu = new Rightu({ ears, voice: new FakeVoice(), director: director as unknown as Director, connectors: [oc, t3], defaultAgent: "t3code", pace: PACE });
  oc.emitThread(makeThread({ id: "old", agent: "opencode", projectId: "oc-shop", status: "waiting", pending: { kind: "approval", id: "x", title: "Run", detail: "ls" } }));
  t3.emitThread(makeThread({ id: "a", projectId: "shop", status: "finished", updatedAt: 1 }));
  oc.emitConnection(true);
  t3.emitConnection(true);

  const project = (connector: FakeConnector) => (connector.callsFor("start").at(-1)?.args[0] as { projectId: string } | undefined)?.projectId;
  director.nextDecision(makeDecision({ kind: "new_task" }));
  await holdAndRelease(rightu, ears, "add a clear button");
  assert.equal(project(t3), "shop");
  assert.equal(oc.callsFor("start").length, 0);

  director.nextDecision(makeDecision({ kind: "new_task", agent: "opencode" }));
  await holdAndRelease(rightu, ears, "in OpenCode, update the readme");
  assert.equal(project(oc), "oc-shop");

  // Only OpenCode knows the blog.
  director.nextDecision(makeDecision({ kind: "new_task", project: makeProject("oc-blog", "blog", "/w/blog") }));
  await holdAndRelease(rightu, ears, "in the blog, add an RSS feed");
  assert.equal(project(oc), "oc-blog");
  assert.equal(t3.callsFor("start").length, 1);
});

test("31. answering 'which project?' carries on with the task that was asked for", async () => {
  const alpha = makeProject("p1", "alpha");
  const beta = makeProject("p2", "beta");
  const { connector, director, rightu, ears } = setup({ projects: [alpha, beta] });
  director.nextDecision(makeDecision({ kind: "new_task" }));
  await holdAndRelease(rightu, ears, "add a login page");
  assert.equal(rightu.view.said, ENGLISH.whichProject);
  director.nextDecision(makeDecision({ kind: "talk", project: beta }));
  await holdAndRelease(rightu, ears, "beta");
  const started = connector.callsFor("start")[0]?.args[0] as { projectId: string; text: string };
  assert.equal(started.projectId, "p2");
  assert.equal(started.text, "Do: add a login page");
});

test("32. answering 'which thread?' stops that one", async () => {
  const { connector, director, rightu, ears } = setup();
  const a = makeThread({ id: "a", status: "running" });
  const b = makeThread({ id: "b", status: "running" });
  connector.emitThread(a);
  connector.emitThread(b);
  director.nextDecision(makeDecision({ kind: "stop" }));
  await holdAndRelease(rightu, ears, "stop");
  assert.equal(connector.callsFor("stop").length, 0);
  director.nextDecision(makeDecision({ kind: "status", thread: b }));
  await holdAndRelease(rightu, ears, "the search one");
  assert.deepEqual(connector.callsFor("stop").map((call) => call.args[0]), ["b"]);
});

// --- Found in the second review ---

/** Speech that takes this long to play. */
const lasting = (ms: number) => Buffer.alloc(Math.round((ms / 1000) * 24_000) * 2);

test("33. a yes said just as the next request begins does not approve that one", async () => {
  const { connector, director, rightu, ears, voice } = setup();
  voice.onSay = async (_text, audio) => audio(lasting(400));
  connector.emitThread(waiting("b", "ap-b"));
  connector.emitThread(waiting("a", "ap-a"));
  await waitFor(() => director.announceCalls.length === 2, 3000, "second request to begin");
  const second = director.announceCalls[1]!.thread.pending!.id;
  await sleep(60); // the second one has only just started
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  await holdAndRelease(rightu, ears, "yes");
  assert.ok(connector.callsFor("approve").every((call) => call.args[1] !== second));
  rightu.close();
});

test("34. clicking a thread does not move the yes to its request", async () => {
  const { connector, director, rightu, ears } = setup();
  const a = waiting("a", "ap-a");
  connector.emitThread(a);
  await heardOut(rightu, director, 1);
  connector.emitThread(waiting("b", "ap-b"));
  await heardOut(rightu, director, 2);
  rightu.focus(a.key);
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  await holdAndRelease(rightu, ears, "yes");
  assert.equal(connector.callsFor("approve").length, 0);
});

test("35. 'allow the payments one and run the linter' never approves the one on screen", async () => {
  const { connector, director, rightu, ears } = setup();
  const payments = waiting("payments", "ap-pay");
  connector.emitThread(payments);
  await heardOut(rightu, director, 1);
  connector.emitThread(waiting("login", "ap-login"));
  await heardOut(rightu, director, 2);
  director.nextDecision(makeDecision({ kind: "follow_up", allow: "yes", thread: payments }));
  await holdAndRelease(rightu, ears, "allow the payments one and also run the linter");
  assert.equal(connector.callsFor("approve").length, 0);
});

test("36. stop said while a change of plan is being handed over still stops the thread", async () => {
  const { connector, director, rightu, ears } = setup();
  const a = makeThread({ id: "a", status: "running" });
  connector.emitThread(a);
  rightu.focus(a.key);
  const gate = deferred<void>();
  connector.handlers.redirect = () => gate.promise;
  director.nextDecision(makeDecision({ kind: "redirect" }));
  const first = holdAndRelease(rightu, ears, "no, do it another way");
  await waitFor(() => connector.callsFor("redirect").length === 1, 2000, "redirect");
  director.nextDecision(makeDecision({ kind: "stop" }));
  await holdAndRelease(rightu, ears, "stop");
  gate.resolve();
  await first;
  await waitFor(() => connector.callsFor("stop").length === 2, 2000, "stop after the redirect");
});

test("37. stopping one thread does not drop work being written for another", async () => {
  const { connector, director, rightu, ears } = setup();
  const a = makeThread({ id: "a", status: "running" });
  const b = makeThread({ id: "b", status: "running" });
  connector.emitThread(a);
  connector.emitThread(b);
  rightu.focus(a.key);
  const gate = deferred<string>();
  director.onInstruction = () => gate.promise;
  director.nextDecision(makeDecision({ kind: "follow_up" }));
  const first = holdAndRelease(rightu, ears, "also add tests");
  await waitFor(() => director.instructionCalls.length === 1, 2000, "writing");
  director.nextDecision(makeDecision({ kind: "stop", thread: b, specific: true }));
  await holdAndRelease(rightu, ears, "stop b");
  gate.resolve("Add tests");
  await first;
  assert.deepEqual(connector.callsFor("send").map((call) => call.args[0]), ["a"]);
  assert.deepEqual(connector.callsFor("stop").map((call) => call.args[0]), ["b"]);
});

test("38. a request that arrives during a follow-up is still read out", async () => {
  const { connector, director, rightu, ears } = setup();
  const a = makeThread({ id: "a", status: "running" });
  connector.emitThread(a);
  rightu.focus(a.key);
  director.onInstruction = async () => {
    connector.emitThread(waiting("a", "ap-a"));
    return "Add tests";
  };
  director.nextDecision(makeDecision({ kind: "follow_up" }));
  await holdAndRelease(rightu, ears, "also add tests");
  await waitFor(() => director.announceCalls.some((event) => event.type === "approval"), 2000, "the request");
});

test("39. an announcement with no words is not tried forever", async () => {
  const { connector, director, rightu } = setup();
  director.onAnnounce = async function* () {};
  connector.emitThread(waiting("a", "ap-a"));
  await sleep(1500);
  assert.ok(director.announceCalls.length <= 5, `${director.announceCalls.length} tries`);
  assert.equal(rightu.view.card?.pending.id, "ap-a");
  await waitIdle(rightu);
});

test("40. nothing is said or shown after close", async () => {
  const { connector, director, rightu, voice } = setup();
  const gate = deferred<void>();
  director.onAnnounce = async function* () {
    await gate.promise;
    yield "Late words.";
  };
  connector.emitThread(waiting("a", "ap-a"));
  await waitFor(() => director.announceCalls.length === 1, 2000, "announcement");
  let views = 0;
  rightu.close();
  rightu.on("view", () => views++);
  gate.resolve();
  await sleep(50);
  assert.equal(voice.sayCalls.length, 0);
  assert.equal(views, 0);
});

// --- The open microphone ---

/** Says something near the open microphone. */
/** Doesn't wait for the rest of the sentence. */
async function piece(rightu: Rightu, ears: FakeEars, text: string): Promise<void> {
  ears.nextText = text;
  rightu.speechStart();
  await rightu.speechEnd();
}

async function aloud(rightu: Rightu, ears: FakeEars, text: string): Promise<void> {
  ears.nextText = text;
  rightu.speechStart();
  await rightu.speechEnd();
  // An order without a task waits a moment for the rest.
  await sleep(75);
  await waitIdle(rightu);
}

test("41. talk that is not for Rightu changes nothing and is not shown", async () => {
  const { connector, director, rightu, ears, voice } = setup();
  director.nextDecision(makeDecision({ kind: "new_task", addressed: 0.2 }));
  await aloud(rightu, ears, "भाई कल के meeting का time क्या है");
  assert.equal(connector.callsFor("start").length, 0);
  assert.equal(voice.sayCalls.length, 0);
  assert.equal(rightu.view.heard, "");
  assert.equal(rightu.view.state, "idle");
});

test("42. an unclear request is only carried out after a yes", async () => {
  const { connector, director, rightu, ears } = setup();
  director.nextDecision(makeDecision({ kind: "new_task", addressed: 0.6 }));
  await aloud(rightu, ears, "run the tests locally once");
  assert.equal(rightu.view.said, ENGLISH.forMe);
  assert.equal(connector.callsFor("start").length, 0);
  director.nextDecision(makeDecision({ kind: "talk", addressed: 0.9, forRightu: "yes" }));
  await aloud(rightu, ears, "yes");
  await waitFor(() => connector.callsFor("start").length === 1, 2000, "start");
  assert.equal((connector.callsFor("start")[0]?.args[0] as { text: string }).text, "Do: run the tests locally once");
});

test("43. an unclear request is dropped after a no, and after silence", async () => {
  const { connector, director, rightu, ears } = setup();
  director.nextDecision(makeDecision({ kind: "stop", addressed: 0.6 }));
  await aloud(rightu, ears, "stop stop don't push that yet");
  director.nextDecision(makeDecision({ kind: "talk", addressed: 0.9, forRightu: "no" }));
  await aloud(rightu, ears, "no");
  assert.equal(connector.calls.filter((call) => call.method !== "connect").length, 0);
});

test("44. saying its name is always enough", async () => {
  const { connector, director, rightu, ears } = setup();
  for (const text of ["Rightu, add dark mode", "right two add a login page", "राइटू, एक test लिखो"]) {
    director.nextDecision(makeDecision({ kind: "new_task", addressed: 0.1 }));
    await aloud(rightu, ears, text);
  }
  assert.equal(connector.callsFor("start").length, 3);
});

test("45. a sentence that stops halfway is joined with its other half", async () => {
  const { connector, director, rightu, ears } = setup();
  director.nextDecision(makeDecision({ kind: "new_task", addressed: 0.95, complete: 0.1 }));
  await piece(rightu, ears, "add a login page with");
  assert.equal(connector.callsFor("start").length, 0);
  director.nextDecision(makeDecision({ kind: "new_task", addressed: 0.95 }));
  await piece(rightu, ears, "Google sign in");
  assert.equal((connector.callsFor("start")[0]?.args[0] as { text: string }).text, "Do: add a login page with Google sign in");
});

test("46. its own voice coming back through the microphone is ignored", async () => {
  const { director, rightu, ears, voice } = setup();
  voice.onSay = async (_text, audio) => audio(lasting(600));
  director.onReply = async function* () {
    yield "The login page is done and all the tests pass.";
  };
  director.nextDecision(makeDecision({ kind: "status", addressed: 0.9 }));
  await aloud(rightu, ears, "how is it going");
  const before = director.understandCalls.length;
  const hushes = voice.hushCalls;
  rightu.speechStart();
  ears.partial?.("login page is done and all the tests");
  assert.equal(voice.hushCalls, hushes);
  ears.nextText = "login page is done and all the tests pass";
  await rightu.speechEnd();
  assert.equal(director.understandCalls.length, before);
});

test("47. it pauses when someone talks, carries on if it was not for Rightu, and stops if it was", async () => {
  const { director, rightu, ears, voice } = setup();
  voice.onSay = async (_text, audio) => audio(lasting(800));
  const holds: boolean[] = [];
  rightu.on("hold", (on) => holds.push(on));
  director.nextDecision(makeDecision({ kind: "status", addressed: 0.9 }));
  await piece(rightu, ears, "how is it going");
  const hushes = voice.hushCalls;
  rightu.speechStart();
  ears.partial?.("hm");
  assert.deepEqual(holds, [], "a cough is nothing");
  ears.partial?.("welcome back to the channel");
  assert.deepEqual(holds, [true]);
  director.nextDecision(makeDecision({ kind: "new_task", addressed: 0.1 }));
  ears.nextText = "welcome back to the channel";
  await rightu.speechEnd();
  assert.deepEqual(holds, [true, false]);
  assert.equal(voice.hushCalls, hushes, "nothing was thrown away");
  assert.equal(rightu.view.state, "speaking");

  rightu.speechStart();
  ears.partial?.("wait stop that");
  director.nextDecision(makeDecision({ kind: "stop", addressed: 0.95 }));
  ears.nextText = "wait stop that";
  await rightu.speechEnd();
  assert.equal(voice.hushCalls, hushes + 1);
  await waitIdle(rightu);
});

test("52. a remark that no thread could know about never reaches a thread", async () => {
  const { connector, director, rightu, ears, voice } = setup();
  const thread = makeThread({ id: "a", status: "finished" });
  connector.emitThread(thread);
  rightu.focus(thread.key);
  director.knowsAnswer = false;
  director.couldKnow = false;
  director.nextDecision(makeDecision({ kind: "question", addressed: 0.78 }));
  await aloud(rightu, ears, "when is tomorrow's meeting");
  assert.equal(connector.callsFor("send").length, 0);
  assert.equal(voice.sayCalls.length, 0);
});

test("48. an open-microphone yes counts only for a request that was heard, and only for a while", async () => {
  const { connector, director, rightu, ears } = setup();
  connector.emitThread(waiting("a", "ap-a"));
  await heardOut(rightu, director);
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes", addressed: 0.9 }));
  await aloud(rightu, ears, "yes go ahead");
  assert.deepEqual(connector.callsFor("approve")[0]?.args, ["a", "ap-a", true]);
});

test("49. a question the thread has not answered yet is passed on, and its reply is read out", async () => {
  const { connector, director, rightu, ears } = setup();
  const thread = makeThread({ id: "server", title: "Server hardening", status: "finished", lastReply: "Lowered the limit." });
  connector.emitThread(thread);
  director.knowsAnswer = false;
  director.nextDecision(makeDecision({ kind: "question", thread, addressed: 0.95 }));
  await aloud(rightu, ears, "which port is the server on?");
  assert.match(String(connector.callsFor("send")[0]?.args[1]), /which port is the server on\?[\s\S]*Do not change any files/);
  connector.emitThread({ ...thread, status: "running" });
  connector.emitThread({ ...thread, status: "finished", lastReply: "Port 8787." });
  await waitFor(() => director.announceCalls.some((event) => event.type === "answer"), 2000, "the answer");
  assert.equal(director.announceCalls.filter((event) => event.type === "finished").length, 0);
});

test("50. an app that is not connected is never swapped for another", async () => {
  const { connector, director, rightu, ears } = setup();
  director.nextDecision(makeDecision({ kind: "question", agent: "opencode", addressed: 0.95 }));
  await aloud(rightu, ears, "ask the media session in OpenCode for its last update");
  assert.equal(rightu.view.said, ENGLISH.appMissing);
  assert.equal(connector.calls.filter((call) => call.method !== "connect").length, 0);
});

test("51. a question about a project without naming a thread goes to its latest thread", async () => {
  const { connector, director, rightu, ears } = setup({ projects: [makeProject("p1", "alpha"), makeProject("p2", "vicious")] });
  connector.emitThread(makeThread({ id: "a", projectId: "p1", projectName: "alpha", status: "finished", updatedAt: 50 }));
  connector.emitThread(makeThread({ id: "old", projectId: "p2", projectName: "vicious", status: "finished", updatedAt: 10 }));
  connector.emitThread(makeThread({ id: "new", projectId: "p2", projectName: "vicious", status: "finished", updatedAt: 40 }));
  director.nextDecision(makeDecision({ kind: "question", project: makeProject("p2", "vicious"), addressed: 0.95 }));
  await aloud(rightu, ears, "what is the server config in vicious?");
  assert.deepEqual(connector.callsFor("messages").map((call) => call.args[0]), ["new"]);
});

// --- Found by simulated users and a trial run ---

test("53. two orders in one sentence go to two places", async () => {
  const { connector, director, rightu, ears } = setup({ projects: [makeProject("p1", "shop-app"), makeProject("p2", "vicious")] });
  const shop = makeThread({ id: "shop", projectId: "p1", projectName: "shop-app", status: "finished" });
  const vicious = makeThread({ id: "vic", projectId: "p2", projectName: "vicious", status: "finished" });
  connector.emitThread(shop);
  connector.emitThread(vicious);
  director.parts = ["in shop app, make search trim spaces", "in vicious, change the log level to info"];
  director.nextDecision(makeDecision({ kind: "follow_up", orders: true, addressed: 0.95 }));
  director.nextDecision(makeDecision({ kind: "follow_up", thread: shop }));
  director.nextDecision(makeDecision({ kind: "follow_up", thread: vicious }));
  await aloud(rightu, ears, "in shop app make the search trim spaces, and in vicious change the log level to info");
  assert.deepEqual(connector.callsFor("send").map((call) => call.args), [
    ["shop", "Do: in shop app, make search trim spaces"],
    ["vic", "Do: in vicious, change the log level to info"],
  ]);
});

test("54. a new sentence after 'was that for me?' is handled, not taken as a no", async () => {
  const { connector, director, rightu, ears } = setup();
  const thread = makeThread({ id: "a", status: "finished" });
  connector.emitThread(thread);
  director.nextDecision(makeDecision({ kind: "stop", addressed: 0.6 }));
  await aloud(rightu, ears, "stop that for now");
  director.nextDecision(makeDecision({ kind: "question", thread, addressed: 0.95, forRightu: "no" }));
  await aloud(rightu, ears, "is the search test in there passing or not");
  assert.equal(director.answerCalls.length, 1);
});

test("55. the user's own words are the answer when they pick none of the options", async () => {
  const { connector, director, rightu, ears } = setup();
  connector.emitThread(makeThread({ id: "q", status: "waiting", pending: { kind: "question", id: "q1", questions: [{ id: "r", text: "Which runner?", options: [{ label: "Jest" }, { label: "Other" }], multiple: false }] } }));
  await heardOut(rightu, director);
  director.nextDecision(makeDecision({ kind: "answer", picked: ["Other"], addressed: 0.95 }));
  await aloud(rightu, ears, "use the one built into node, no dependencies");
  assert.deepEqual(connector.callsFor("answer")[0]?.args[2], { r: ["Do: use the one built into node, no dependencies"] });
});

test("56. an instruction is not mistaken for a yes or no while a request waits", async () => {
  const { connector, director, rightu, ears } = setup();
  const other = makeThread({ id: "b", title: "Server", status: "finished" });
  connector.emitThread(other);
  connector.emitThread(waiting("a", "ap-a"));
  await heardOut(rightu, director);
  director.nextDecision(makeDecision({ kind: "approval", allow: "unclear", otherwise: "follow_up", thread: other, addressed: 0.95 }));
  await aloud(rightu, ears, "tell the server one to fix only that and leave the port alone");
  assert.equal(connector.callsFor("approve").length, 0);
  assert.equal(connector.callsFor("send")[0]?.args[0], "b");
});

test("57. 'no, do it this way instead' refuses and passes the instruction on", async () => {
  const { connector, director, rightu, ears } = setup();
  connector.emitThread(waiting("a", "ap-a"));
  await heardOut(rightu, director);
  director.nextDecision(makeDecision({ kind: "approval", allow: "no", sure: 0.4, addressed: 0.95 }));
  await aloud(rightu, ears, "no don't do that, use the built in one instead please");
  assert.deepEqual(connector.callsFor("approve")[0]?.args, ["a", "ap-a", false]);
  assert.equal(connector.callsFor("send")[0]?.args[0], "a");
});

test("58. after several waiting requests were named together, a bare yes is read back first", async () => {
  const { connector, director, rightu, ears } = setup();
  connector.emitThread(waiting("a", "ap-a"));
  await heardOut(rightu, director, 1);
  connector.emitThread(waiting("b", "ap-b"));
  await heardOut(rightu, director, 2);
  director.nextDecision(makeDecision({ kind: "status", several: true, addressed: 0.95 }));
  await aloud(rightu, ears, "what is waiting for me");
  await waitIdle(rightu);
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes", addressed: 0.95 }));
  await aloud(rightu, ears, "yes allow that");
  assert.equal(connector.callsFor("approve").length, 0);
});

test("59. which thread is asked with two names, and stop says what it stopped", async () => {
  const { connector, director, rightu, ears } = setup();
  const a = makeThread({ id: "a", title: "Fix login", status: "running" });
  const b = makeThread({ id: "b", title: "Payments", status: "running" });
  connector.emitThread(a);
  connector.emitThread(b);
  director.nextDecision(makeDecision({ kind: "stop", addressed: 0.95 }));
  await aloud(rightu, ears, "stop");
  assert.match(rightu.view.said, /Fix login.*Payments|Payments.*Fix login/);
  director.nextDecision(makeDecision({ kind: "stop", thread: b, addressed: 0.95 }));
  await aloud(rightu, ears, "the payments one");
  assert.equal(rightu.view.said, "Stopped Payments.");
});

test("60. work for a named thread goes there, unless a new thread was asked for", async () => {
  const { connector, director, rightu, ears } = setup();
  const thread = makeThread({ id: "blog", title: "Move blog to Astro", status: "finished" });
  connector.emitThread(thread);
  director.nextDecision(makeDecision({ kind: "new_task", thread, addressed: 0.95 }));
  await aloud(rightu, ears, "get the blog move to set up the RSS feed");
  assert.equal(connector.callsFor("start").length, 0);
  assert.equal(connector.callsFor("send")[0]?.args[0], "blog");
  director.nextDecision(makeDecision({ kind: "new_task", thread, addressed: 0.95 }));
  await aloud(rightu, ears, "start a new thread for the blog RSS feed");
  assert.equal(connector.callsFor("start").length, 1);
});

test("61. 'keep it short' lasts until the user wants details", async () => {
  const { director, rightu, ears } = setup();
  await aloud(rightu, ears, "keep it short please");
  assert.equal(director.brief, true);
  await aloud(rightu, ears, "what is running");
  assert.equal(director.brief, true);
  await aloud(rightu, ears, "tell me in detail");
  assert.equal(director.brief, false);
});

test("62. a named thread that can't be found is asked about, never swapped for another", async () => {
  const { connector, director, rightu, ears } = setup();
  const last = makeThread({ id: "last", title: "Query media session", status: "finished" });
  const old = makeThread({ id: "old", title: "Collect prompts", status: "finished", updatedAt: 1 });
  connector.emitThread(last);
  connector.emitThread(old);
  for (const kind of ["follow_up", "new_task"] as const) {
    director.nextDecision(makeDecision({ kind, specific: true, agent: "t3code", addressed: 0.95 }));
    await aloud(rightu, ears, "in the prompt analysis thread run the catch-up skill");
    assert.equal(connector.callsFor("send").length + connector.callsFor("start").length, 0);
    assert.equal(rightu.view.said, "Which thread?");
  }
  // The answer finishes the order.
  director.nextDecision(makeDecision({ kind: "follow_up", specific: true, thread: old, addressed: 0.95 }));
  await aloud(rightu, ears, "collect prompts");
  assert.equal(connector.callsFor("send")[0]?.args[0], "old");
  assert.match(String(director.instructionCalls.at(-1)), /catch-up/);
});

test("63. work for an app with several threads is asked about too", async () => {
  const { connector, director, rightu, ears } = setup();
  connector.emitThread(makeThread({ id: "a", title: "Fix login", status: "finished" }));
  connector.emitThread(makeThread({ id: "b", title: "Payments", status: "finished" }));
  director.nextDecision(makeDecision({ kind: "follow_up", agent: "t3code", addressed: 0.95 }));
  await aloud(rightu, ears, "in T3 code make it slower");
  assert.equal(connector.callsFor("send").length, 0);
  assert.match(rightu.view.said, /Fix login.*Payments|Payments.*Fix login/);
});

test("64. 'not there, in that one' takes the order back and moves it", async () => {
  const { connector, director, rightu, ears } = setup();
  const wrong = makeThread({ id: "wrong", title: "Media session", status: "finished" });
  const right = makeThread({ id: "right", title: "Collect prompts", status: "finished" });
  connector.emitThread(wrong);
  connector.emitThread(right);
  director.nextDecision(makeDecision({ kind: "follow_up", thread: wrong, addressed: 0.95 }));
  await aloud(rightu, ears, "run the catch-up skill");
  director.nextDecision(makeDecision({ kind: "redirect", thread: wrong, moveTo: { thread: right }, orders: true, addressed: 0.95 }));
  await aloud(rightu, ears, "no not there, run it in collect prompts");
  assert.deepEqual(connector.callsFor("stop").map((call) => call.args[0]), ["wrong"]);
  assert.deepEqual(connector.callsFor("send").map((call) => call.args[0]), ["wrong", "right"]);
  assert.equal(connector.callsFor("redirect").length, 0);
  assert.match(String(director.instructionCalls.at(-1)), /catch-up/);
});

test("65. moving an order leaves work that was already going on there alone", async () => {
  const { connector, director, rightu, ears } = setup();
  const wrong = makeThread({ id: "wrong", title: "Media session", status: "running" });
  const right = makeThread({ id: "right", title: "Collect prompts", status: "finished" });
  connector.emitThread(wrong);
  connector.emitThread(right);
  director.nextDecision(makeDecision({ kind: "follow_up", thread: wrong, addressed: 0.95 }));
  await aloud(rightu, ears, "run the catch-up skill");
  director.nextDecision(makeDecision({ kind: "redirect", moveTo: { thread: right }, addressed: 0.95 }));
  await aloud(rightu, ears, "not there, in collect prompts");
  assert.equal(connector.callsFor("stop").length, 0);
});

test("66. only its name is a call, not something to pass on", async () => {
  const { connector, director, rightu, ears } = setup();
  const thread = makeThread({ id: "a", title: "Fix login", status: "finished" });
  connector.emitThread(thread);
  director.nextDecision(makeDecision({ kind: "follow_up", thread, addressed: 0.95 }));
  await aloud(rightu, ears, "Rightu.");
  assert.equal(connector.callsFor("send").length, 0);
  assert.equal(rightu.view.said, "Yes?");
});

test("67. an old thread is still offered when its name or project is said", () => {
  const recent = Array.from({ length: 60 }, (_, i) => makeThread({ id: `r${i}`, title: `Recent ${i}` }));
  const old = makeThread({ id: "old", title: "Collect prompts across projects", projectName: "prompt-analysis" });
  for (const text of ["run it in collect prompt across project", "in the prompt analysis thread, run it"]) assert.ok(candidates(text, [...recent, old]).includes(old));
  assert.equal(candidates("make it blue", [...recent, old]).includes(old), false);
});

test("68. every sentence is spoken in its own language, so numbers are too", async () => {
  const { voice, director, rightu, ears } = setup();
  director.nextDecision(makeDecision({ kind: "stop", addressed: 0.95 }));
  await aloud(rightu, ears, "stop");
  assert.equal(voice.languages.at(-1), "en-IN");
  director.nextDecision(makeDecision({ kind: "stop", addressed: 0.95 }));
  await aloud(rightu, ears, "रोक दो");
  assert.equal(voice.languages.at(-1), "hi-IN");
});

test("69. a new voice is used at once and can be heard", async () => {
  const { voice, rightu } = setup();
  rightu.useVoice("shubh_enhi_companion");
  await waitFor(() => voice.sayCalls.length > 0, 1000, "the voice");
  await waitIdle(rightu);
  assert.deepEqual(voice.speakers, ["shubh_enhi_companion"]);
  assert.deepEqual(voice.sayCalls, ["This is how I sound now."]);
});

test("69b. going through voices does not wait for the one before, but news is not cut off", async () => {
  const { voice, rightu } = setup();
  voice.onSay = async (_text, audio) => audio(Buffer.alloc(48_000 * 5));
  rightu.useVoice("shubh_enhi_companion");
  await sleep(20);
  assert.equal(rightu.view.state, "speaking");
  rightu.useVoice("aparna_en_edtech");
  await sleep(20);
  assert.equal(voice.hushCalls, 1);
  assert.deepEqual(voice.only, ["shubh_enhi_companion", "aparna_en_edtech"]);
  await rightu.say("status");
  const before = [voice.sayCalls.length, voice.hushCalls];
  assert.equal(rightu.view.state, "speaking");
  rightu.useVoice("sunny_en_social");
  await sleep(20);
  assert.deepEqual([voice.sayCalls.length, voice.hushCalls], before, "an answer was cut off by a voice");
});

test("69c. a voice for another language is heard in that language, and used when it is spoken", async () => {
  const { voice, director, rightu, ears } = setup();
  rightu.useVoice("vijay_ta_narration");
  await waitFor(() => voice.sayCalls.length > 0, 1000, "the voice");
  await waitIdle(rightu);
  assert.deepEqual([voice.sayCalls.at(-1), voice.languages.at(-1), voice.only.at(-1)], ["இப்போ என் voice இப்படி இருக்கும்.", "ta-IN", "vijay_ta_narration"]);
  assert.notEqual(voice.speakers.at(-1), "vijay_ta_narration", "Hindi and English keep their own voice");
  director.nextDecision(makeDecision({ kind: "stop", addressed: 0.95 }));
  ears.nextLanguage = languageFor("ta-IN");
  await aloud(rightu, ears, "அதை நிறுத்து");
  assert.equal(voice.speakers.at(-1), "vijay_ta_narration");
  rightu.useVoice("no_such_voice");
  assert.equal(voice.speakers.at(-1), "vijay_ta_narration");
});

test("69d. trying voices does not become part of the conversation, and rushing past them asks for one only", async () => {
  const { voice, director, rightu } = setup();
  await rightu.say("what is going on?");
  await waitIdle(rightu);
  voice.sayCalls = [], voice.languages = [], voice.only = [];
  for (const speaker of ["shubh_en_ads", "sunny_en_social", "anand_hi_news"]) rightu.useVoice(speaker);
  await waitFor(() => voice.sayCalls.length > 0, 1000, "the voice");
  await waitIdle(rightu);
  assert.deepEqual([voice.sayCalls, voice.languages, voice.only], [["अब मेरी आवाज़ ऐसी है।"], ["hi-IN"], ["anand_hi_news"]]);
  rightu.useVoice("shubh_en_ads");
  await waitFor(() => voice.sayCalls.length > 1, 1000, "the voice");
  await waitIdle(rightu);
  assert.deepEqual([voice.sayCalls[1], voice.languages[1]], ["This is how I sound now.", "en-IN"]);
  await rightu.say("what is going on?");
  assert.ok(director.toldBefore.includes("Here is the status."), "the last answer was forgotten");
  assert.ok(!director.toldBefore.includes("This is how I sound"), "a sample was remembered");
  assert.equal(director.understandCalls.at(-1)!.lastSpoken, "Here is the status.");
});

test("70. only names that sound like something said are offered to the writer", () => {
  const names = ["swww", "kubectl", "media-toggle.sh", "authStore"];
  assert.deepEqual(alike("make the wallpaper animation longer because it is very quick", names), []);
  assert.deepEqual(alike("restart it with cube cuttle", names), ["kubectl"]);
  assert.deepEqual(alike("look at the media toggle script", names), ["media-toggle.sh"]);
});

const MODELS = [
  { id: "go/flash", name: "DeepSeek V4.1 Flash", provider: "go", efforts: ["low", "high", "max"] },
  { id: "go/opus", name: "Claude Opus 5.6", provider: "go", efforts: ["low", "high"] },
];
/** A connector that can also change models and threads, and notes what it was asked. */
function able(connector: FakeConnector) {
  const calls: [string, ...unknown[]][] = [];
  const note = (name: string) => async (...args: unknown[]) => void calls.push([name, ...args]);
  Object.assign(connector, {
    models: async () => ({ list: MODELS, now: { model: "go/opus", effort: "low" } }),
    useModel: note("useModel"), archive: note("archive"), rename: note("rename"), compact: note("compact"), planMode: note("planMode"),
    forgetLast: async () => (calls.push(["forgetLast"]), true),
    changes: async () => ({ files: ["src/a.ts", "src/b.ts"], added: 12, removed: 3 }),
  });
  return calls;
}

test("71. 'open a new thread' opens one and sends nothing, and the next words go to it", async () => {
  const { connector, director, rightu, ears } = setup();
  director.nextDecision(makeDecision({ kind: "new_task", task: false, addressed: 0.95 }));
  await aloud(rightu, ears, "open a new thread");
  assert.equal((connector.callsFor("start")[0]?.args[0] as { text: unknown }).text, null);
  assert.match(rightu.view.said, /Opened a new thread in alpha on T3 Code\. What should it do\?/);
  connector.emitThread(makeThread({ id: connector.nextStartId, title: "New thread", status: "idle" }));
  director.nextDecision(makeDecision({ kind: "new_task", addressed: 0.95 }));
  await aloud(rightu, ears, "check the free storage");
  assert.equal(connector.callsFor("start").length, 1);
  assert.equal(connector.callsFor("send")[0]?.args[0], connector.nextStartId);
});

test("72. the home folder is never swapped for the current project", async () => {
  const { connector, director, rightu, ears } = setup();
  const home = { id: homedir(), name: HOME, path: homedir() };
  director.nextDecision(makeDecision({ kind: "new_task", task: false, project: home, addressed: 0.95 }));
  await aloud(rightu, ears, "open a new thread in the home folder");
  assert.equal(connector.callsFor("start").length, 0);
  assert.match(rightu.view.said, /doesn't have that folder/);
  const added: unknown[] = [];
  Object.assign(connector, { addProject: async (name: string, path: string) => (added.push(path), { id: "home", name, path }) });
  director.nextDecision(makeDecision({ kind: "new_task", task: false, project: home, addressed: 0.95 }));
  await aloud(rightu, ears, "open a new thread in the home folder");
  assert.deepEqual(added, [homedir()]);
  assert.equal((connector.callsFor("start")[0]?.args[0] as { projectId: string }).projectId, "home");
});

test("73. changing the effort changes a setting and sends nothing", async () => {
  const { connector, director, rightu, ears } = setup();
  const calls = able(connector);
  const thread = makeThread({ id: "a", title: "Storage", status: "failed" });
  connector.emitThread(thread);
  director.picked = { named: false, model: null, effort: "high" };
  director.nextDecision(makeDecision({ kind: "follow_up", thread, model: true, task: false, addressed: 0.95 }));
  await aloud(rightu, ears, "change the variant to high");
  assert.deepEqual(calls, [["useModel", "a", { model: "go/opus", effort: "high" }]]);
  assert.equal(connector.callsFor("send").length, 0);
  assert.equal(rightu.view.said, "Storage now uses Claude Opus 5.6, high.");
});

test("74. an effort the model lacks is asked about, and the answer keeps the model", async () => {
  const { connector, director, rightu, ears } = setup();
  const calls = able(connector);
  const thread = makeThread({ id: "a", title: "Storage", status: "finished" });
  connector.emitThread(thread);
  director.picked = { named: true, model: MODELS[0]!, effort: "medium" };
  director.nextDecision(makeDecision({ kind: "follow_up", thread, model: true, addressed: 0.95 }));
  await aloud(rightu, ears, "use DeepSeek on medium and check again");
  assert.match(rightu.view.said, /DeepSeek V4.1 Flash only has low, high, max/);
  assert.equal(connector.callsFor("send").length, 0);
  director.picked = { named: false, model: null, effort: "high" };
  director.nextDecision(makeDecision({ kind: "talk", model: true, task: false, addressed: 0.95 }));
  await aloud(rightu, ears, "high");
  assert.deepEqual(connector.callsFor("send")[0]?.args[2], { use: { model: "go/flash", effort: "high" } });
  assert.equal(calls.length, 0);
});

test("75. answering 'which project?' keeps the task", async () => {
  const projects = [makeProject("p1", "alpha"), makeProject("p2", "shop")];
  const { connector, director, rightu, ears } = setup({ projects });
  director.nextDecision(makeDecision({ kind: "new_task", addressed: 0.95 }));
  await aloud(rightu, ears, "add dark mode");
  assert.equal(rightu.view.said, "Which project?");
  director.nextDecision(makeDecision({ kind: "talk", task: false, project: projects[1]!, addressed: 0.95 }));
  await aloud(rightu, ears, "in the shop app");
  const start = connector.callsFor("start")[0]?.args[0] as { projectId: string; text: string };
  assert.equal(start.projectId, "p2");
  assert.match(start.text, /dark mode/);
});

test("76. a thread can be archived, brought back, renamed and asked what changed", async () => {
  const { connector, director, rightu, ears } = setup();
  const calls = able(connector);
  const thread = makeThread({ id: "a", title: "Storage", status: "finished" });
  connector.emitThread(thread);
  const say = async (control: Decision["control"], text: string) => {
    director.nextDecision(makeDecision({ kind: "follow_up", thread, control, addressed: 0.95 }));
    await aloud(rightu, ears, text);
    return rightu.view.said;
  };
  assert.equal(await say("changes", "what changed"), "2 files changed, 12 lines added and 3 removed: a.ts, b.ts.");
  assert.equal(await say("rename", "call it payments fix"), "It's called Payments fix now.");
  assert.match(await say("archive", "archive it"), /archived/);
  assert.equal(await say("unarchive", "bring it back"), "Storage is back.");
  assert.deepEqual(calls.filter(([name]) => name === "archive"), [["archive", "a", true], ["archive", "a", false]]);
  assert.equal(connector.callsFor("send").length, 0);
});

test("77. an app that can't do something says so", async () => {
  const { connector, director, rightu, ears } = setup();
  const thread = makeThread({ id: "a", title: "Storage", status: "finished" });
  connector.emitThread(thread);
  director.nextDecision(makeDecision({ kind: "follow_up", thread, control: "archive", addressed: 0.95 }));
  await aloud(rightu, ears, "archive it");
  assert.equal(rightu.view.said, "T3 Code can't do that by voice yet.");
});

test("78. a folder that was ruled out is never used", async () => {
  const { connector, director, rightu, ears } = setup({ projects: [makeProject("p1", "shop")] });
  Object.assign(connector, { addProject: async (name: string, path: string) => ({ id: "home", name, path }) });
  director.nextDecision(makeDecision({ kind: "new_task", task: false, project: { id: homedir(), name: HOME, path: homedir() }, addressed: 0.95 }));
  await aloud(rightu, ears, "new thread, but not in the shop folder. Just open it in the home folder");
  assert.equal((connector.callsFor("start")[0]?.args[0] as { projectId: string }).projectId, "home");
});

test("79. a thread in another app than the one named is never used", async () => {
  const other = new FakeConnector([makeProject("p9", "alpha")], "opencode", "OpenCode");
  const { connector, director, rightu, ears } = setup({ also: other });
  const thread = makeThread({ id: "a", title: "Fix login", status: "finished" });
  connector.emitThread(thread);
  other.emitConnection(true);
  director.nextDecision(makeDecision({ kind: "follow_up", thread, agent: "opencode", addressed: 0.95 }));
  await aloud(rightu, ears, "in OpenCode, tell the login thread to run the tests");
  assert.equal(connector.callsFor("send").length + other.callsFor("send").length + other.callsFor("start").length, 0);
  assert.equal(rightu.view.said, "Which thread?");
});

test("80. an order moved off a busy thread is taken back there", async () => {
  const { connector, director, rightu, ears } = setup();
  const calls = able(connector);
  const wrong = makeThread({ id: "wrong", title: "Login", status: "running" });
  const right = makeThread({ id: "right", title: "Guide", status: "finished" });
  connector.emitThread(wrong);
  connector.emitThread(right);
  director.nextDecision(makeDecision({ kind: "follow_up", thread: wrong, addressed: 0.95 }));
  await aloud(rightu, ears, "run the linter");
  director.nextDecision(makeDecision({ kind: "redirect", moveTo: { thread: right }, addressed: 0.95 }));
  await aloud(rightu, ears, "no, in the guide thread");
  assert.deepEqual(calls.map(([name]) => name), ["forgetLast"]);
  assert.deepEqual(connector.callsFor("send").map((call) => call.args[0]), ["wrong", "right"]);
  assert.equal(connector.callsFor("stop").length, 0);
});

test("81. a running thread is not archived in passing", async () => {
  const { connector, director, rightu, ears } = setup();
  const calls = able(connector);
  const thread = makeThread({ id: "a", title: "Login", status: "running" });
  connector.emitThread(thread);
  director.nextDecision(makeDecision({ kind: "stop", thread, control: "archive", addressed: 0.95 }));
  await aloud(rightu, ears, "archive that thread");
  assert.equal(calls.length + connector.callsFor("stop").length, 0);
  assert.match(rightu.view.said, /still working/);
});

test("82. 'it' is the thread that was just opened, whatever a model picks", async () => {
  const { connector, director, rightu, ears } = setup();
  const storage = makeThread({ id: "s", title: "Current free storage", status: "finished", lastReply: "18 GB are free." });
  connector.emitThread(storage);
  director.nextDecision(makeDecision({ kind: "new_task", task: false, addressed: 0.95 }));
  await aloud(rightu, ears, "open a new thread");
  connector.emitThread(makeThread({ id: connector.nextStartId, title: "New thread", status: "idle" }));
  director.nextDecision(makeDecision({ kind: "follow_up", thread: storage, addressed: 0.95 }));
  await aloud(rightu, ears, "ask it to say hello and nothing else");
  assert.equal(connector.callsFor("send")[0]?.args[0], connector.nextStartId);
});

test("83. a thread is found by what it wrote, but not without any shared word", () => {
  const thread = makeThread({ id: "a", title: "Recording screen", projectName: "sidekick", lastReply: "It is installed on the Pixel with adb." });
  assert.equal(mentions("did it install on my Pixel", thread), true);
  assert.equal(mentions("ask it to say hello and nothing else", thread), false);
});

test("84. work stays in the current thread when another one only shares an everyday word", () => {
  const blog = makeThread({ id: "b", title: "Move blog to Astro", projectName: "blog", lastReply: "Two posts still fail to build because of the charts." });
  assert.equal(mentions("delete everything in the build folder and build again", blog, true), false);
  assert.equal(mentions("fix those two posts with the charts", blog, true), true);
  assert.equal(mentions("why does it fail to build", blog), true);
});

test("85. a short word is not taken for a name, and a name is kept", () => {
  assert.equal(alikeSound("T3 Code.", "हाँ।"), false);
  assert.equal(alikeSound("T3 Code.", "D3 code."), true);
  assert.equal(alikeSound("Rightu.", "Right."), true);
});

/** Talks in pieces, with a pause after each one. `gap` is how long the next piece takes to begin. */
async function inPieces(rightu: Rightu, ears: FakeEars, pieces: string[], gap = 10): Promise<void> {
  for (const text of pieces) {
    rightu.speechStart();
    ears.nextText = text;
    await rightu.speechEnd();
    await sleep(gap);
  }
}

test("86. a sentence with several pauses is carried out once, as a whole", async () => {
  const { connector, director, rightu, ears } = setup();
  director.nextDecision(makeDecision({ kind: "new_task", task: false, complete: 0.9, addressed: 0.95 }));
  director.nextDecision(makeDecision({ kind: "new_task", task: false, complete: 0.06, addressed: 0.95 }));
  director.nextDecision(makeDecision({ kind: "new_task", task: true, complete: 0.96, addressed: 0.95 }));
  await inPieces(rightu, ears, ["in OpenCode", "open a new thread with uh", "Opus and ask it how much storage is left"]);
  await waitIdle(rightu);
  assert.equal(connector.callsFor("start").length, 1);
  assert.equal(director.understandCalls.at(-1)?.text, "in OpenCode open a new thread with uh Opus and ask it how much storage is left");
});

test("87. when the user is talking again already, nothing is carried out yet, except a stop", async () => {
  const { connector, director, rightu, ears } = setup();
  const thread = makeThread({ id: "a", title: "Fix login", status: "running" });
  connector.emitThread(thread);
  const gate = deferred<Decision>();
  director.onUnderstand = () => gate.promise;
  rightu.speechStart();
  ears.nextText = "fix the header";
  const first = rightu.speechEnd();
  await sleep(5);
  rightu.speechStart(); // goes on before the first piece was understood
  gate.resolve(makeDecision({ kind: "follow_up", thread, complete: 0.95, addressed: 0.95 }));
  await first;
  assert.equal(connector.callsFor("send").length, 0);
  director.onUnderstand = null;
  director.nextDecision(makeDecision({ kind: "follow_up", thread, complete: 0.95, addressed: 0.95 }));
  ears.nextText = "and the footer";
  await rightu.speechEnd();
  await waitIdle(rightu);
  assert.equal(connector.callsFor("send").length, 1);
  assert.match(String(director.instructionCalls.at(-1)), /fix the header and the footer/);
  director.nextDecision(makeDecision({ kind: "stop", thread, complete: 0.1, addressed: 0.95 }));
  await inPieces(rightu, ears, ["stop"], 0);
  assert.equal(connector.callsFor("stop").length, 1);
});

test("88. thinking on aloud is not a yes to 'was that for me?'", async () => {
  const { connector, director, rightu, ears } = setup();
  const thread = makeThread({ id: "a", title: "Home page", status: "finished" });
  connector.emitThread(thread);
  director.nextDecision(makeDecision({ kind: "follow_up", thread, addressed: 0.6 }));
  await aloud(rightu, ears, "this page looks very primitive");
  assert.equal(rightu.view.said, "Was that for me?");
  director.nextDecision(makeDecision({ kind: "follow_up", addressed: 0.2, forRightu: "yes" }));
  await aloud(rightu, ears, "okay, I think I know what we need to change here");
  assert.equal(connector.callsFor("send").length, 0);
});

test("89. opening a thread that is there sends nothing, and the next words go to it", async () => {
  const { connector, director, rightu, ears } = setup();
  const thread = makeThread({ id: "s", title: "Sidekick", status: "finished" });
  connector.emitThread(thread);
  director.nextDecision(makeDecision({ kind: "new_task", thread, specific: true, task: false, addressed: 0.95 }));
  await aloud(rightu, ears, "open the sidekick thread in T3 code");
  assert.equal(connector.calls.filter((call) => call.method === "send" || call.method === "start").length, 0);
  assert.equal(rightu.view.said, "Okay, Sidekick. What should it do?");
  director.nextDecision(makeDecision({ kind: "follow_up", addressed: 0.95 }));
  await aloud(rightu, ears, "run the catch-up skill");
  assert.equal(connector.callsFor("send")[0]?.args[0], "s");
});

test("90. the parts of a long recording become one sentence", () => {
  assert.equal(join(["With that model.", "And on low effort."]), "With that model and on low effort.");
  assert.equal(join(["I want to use.", "OpenCode for this."]), "I want to use OpenCode for this.");
  assert.equal(join(["", "Yes."]), "Yes.");
});

test("91. a question about the first of two orders is asked again after the second", async () => {
  const { connector, director, rightu, ears } = setup();
  const a = makeThread({ id: "a", title: "Homepage", status: "finished" });
  const b = makeThread({ id: "b", title: "Login page", status: "finished" });
  const c = makeThread({ id: "c", title: "Blog", status: "finished" });
  for (const thread of [a, b, c]) connector.emitThread(thread);
  director.parts = ["make it look good", "fix the feed in the blog"];
  director.nextDecision(makeDecision({ kind: "follow_up", orders: true, addressed: 0.95 }));
  director.nextDecision(makeDecision({ kind: "follow_up", specific: true, maybe: [a, b] }));
  director.nextDecision(makeDecision({ kind: "follow_up", thread: c, specific: true }));
  await aloud(rightu, ears, "make it look good and fix the feed in the blog");
  assert.deepEqual(connector.callsFor("send").map((call) => call.args[0]), ["c"]);
  assert.equal(rightu.view.said, "Do you mean Homepage, or Login page?");
  director.nextDecision(makeDecision({ kind: "follow_up", thread: a, specific: true, addressed: 0.95 }));
  await aloud(rightu, ears, "the homepage");
  assert.deepEqual(connector.callsFor("send").map((call) => call.args[0]), ["c", "a"]);
  assert.match(String(director.instructionCalls.at(-1)), /look good/);
});

test("92. it answers in the language of the sentence, and not of one misheard word", () => {
  assert.equal(styleOf("change the port from 3000 to 8080 and also check the और the middleware"), "english");
  assert.equal(styleOf("login page पे Google sign in add करो"), "local");
  assert.equal(styleOf("Open the sidekick thread and then அதுல catch up skill run பண்ணு"), "local");
  assert.equal(styleOf("हाँ"), "local");
});

/** A thread that asks, after the request was read out. */
async function asksFor(always: { scope: "thread" | "project"; covers: string[] } | undefined) {
  const parts = setup();
  const pending = { kind: "approval" as const, id: "p1", title: "Run a command", detail: "x", ...(always && { always }) };
  parts.connector.emitThread(makeThread({ id: "a", title: "Storage", status: "running" }));
  parts.connector.emitThread(makeThread({ id: "a", title: "Storage", status: "waiting", pending }));
  await heardOut(parts.rightu, parts.director);
  const say = async (text: string, allow: "yes" | "no") => {
    parts.director.nextDecision(makeDecision({ kind: "approval", allow, forThread: true, addressed: 0.95 }));
    await aloud(parts.rightu, parts.ears, text);
    return parts.rightu.view.said;
  };
  return { ...parts, say, calls: () => parts.connector.callsFor("approve").map((call) => call.args) };
}

test("93. 'allow always' stops the app from asking about harmless commands", async () => {
  const { say, calls } = await asksFor({ scope: "project", covers: ["df", "lsblk"] });
  assert.equal(await say("allow always", "yes"), "Okay. T3 Code won't ask about df, lsblk again in this project.");
  assert.deepEqual(calls(), [["a", "p1", true, true]]);
});

test("94. always allowing something that can do harm is asked back first", async () => {
  const { say, calls } = await asksFor({ scope: "project", covers: ["git push"] });
  assert.equal(await say("allow always", "yes"), "That would always allow git push in this project. Are you sure?");
  assert.deepEqual(calls(), []);
  assert.equal(await say("yes", "yes"), "Okay. T3 Code won't ask about git push again in this project.");
  assert.deepEqual(calls(), [["a", "p1", true, true]]);
});

test("95. after 'not always' it can still be allowed once", async () => {
  const { say, calls } = await asksFor({ scope: "project", covers: ["rm"] });
  await say("always", "yes");
  assert.equal(await say("no", "no"), "Okay, not always. Should I allow it this once?");
  assert.deepEqual(calls(), []);
  assert.match(await say("yes", "yes"), /allowed/i);
  assert.deepEqual(calls(), [["a", "p1", true]]);
});

test("96. 'everything in this thread' never becomes 'always in this project'", async () => {
  const project = await asksFor({ scope: "project", covers: ["df"] });
  assert.match(await project.say("allow everything it asks in this thread", "yes"), /allowed this once/);
  assert.deepEqual(project.calls(), [["a", "p1", true]]);
  const thread = await asksFor({ scope: "thread", covers: [] });
  assert.equal(await thread.say("allow everything it asks in this thread", "yes"), "Okay, allowed for the rest of this thread.");
});

test("the widget is told who works in a thread, what it last said, and that someone is talking", async () => {
  const { rightu, ears, connector } = setup();
  connector.emitThread({ ...makeThread({ id: "a", status: "finished", lastReply: "## Done\n\nI fixed `login.ts`.\n\n```ts\nsecret()\n```\n- See [the docs](https://x.y)" }), origin: "claude" });
  connector.emitThread(makeThread({ id: "b", status: "failed", lastError: "Out of credits", lastReply: "Earlier reply" }));
  const shown = (id: string) => rightu.view.threads.find((thread) => thread.key === `t3code:${id}`)!;
  assert.deepEqual([shown("a").from, shown("a").content], ["claude", "Done I fixed login.ts. See the docs"]);
  assert.deepEqual([shown("b").from, shown("b").content], ["t3", "Out of credits"]);
  assert.equal(rightu.view.hearing, false);
  rightu.speechStart();
  assert.equal(rightu.view.hearing, true);
  ears.nextText = "";
  await rightu.speechEnd();
  assert.equal(rightu.view.hearing, false);
  rightu.close();
});

test("two of its own words, heard from the speakers, do not pause it", async () => {
  const { rightu, voice, ears } = setup();
  const held: boolean[] = [];
  rightu.on("hold", (on) => held.push(on));
  voice.onSay = async (_text, audio) => audio(Buffer.alloc(48_000 * 2));
  rightu.useVoice("shubh_enhi_companion");
  await waitFor(() => rightu.view.state === "speaking", 1000, "speaking");
  rightu.speechStart();
  ears.partial!(rightu.view.said.split(" ").slice(0, 2).join(" "));
  assert.deepEqual(held, []);
  ears.partial!("open settings");
  assert.deepEqual(held, [true]);
  rightu.close();
});

test("it counts as speaking for as long as the widget still plays", async () => {
  const { rightu, voice } = setup();
  voice.onSay = async (_text, audio) => audio(Buffer.alloc(4800)); // 0.1 s
  rightu.useVoice("shubh_enhi_companion");
  await waitFor(() => rightu.view.state === "speaking", 1000, "speaking");
  rightu.playing(500, 0);
  await sleep(300);
  assert.equal(rightu.view.state, "speaking");
  await waitIdle(rightu);
  rightu.playing(5000, 0); // Too late to count.
  assert.equal(rightu.view.state, "idle");
  rightu.close();
});

test("every piece of sound comes with the sentence it belongs to", async () => {
  const { rightu, voice, director } = setup();
  const lines: { id: number; text: string }[] = [];
  rightu.on("audio", (_pcm, line) => lines.push(line));
  const ended: number[] = [];
  rightu.on("lineEnd", (id) => ended.push(id));
  voice.onSay = async (_text, audio) => (audio(SHORT_PCM), audio(SHORT_PCM));
  director.onReply = async function* () { yield "Same."; yield "Same."; };
  await rightu.say("what is going on?");
  await waitIdle(rightu);
  const reply = lines.filter((line) => line.text === "Same.");
  assert.equal(reply.length, 4);
  assert.equal(new Set(reply.map((line) => line.id)).size, 2);
  for (const { id } of reply) assert.equal(ended.filter((one) => one === id).length, 1, "it is told when a sentence has all its sound");
  rightu.close();
});

/** Other news came after the request was read out, as when another thread fails. */
async function otherNews(parts: Awaited<ReturnType<typeof asksFor>>) {
  const { connector, rightu, director } = parts;
  await sleep(30);
  connector.emitThread(makeThread({ id: "b", title: "Features", status: "running" }));
  connector.emitThread(makeThread({ id: "b", title: "Features", status: "failed", lastError: "no" }));
  await waitFor(() => director.announceCalls.some((event) => event.type === "failed"), 3000, "the other news");
  await waitIdle(rightu);
}

test("97. 'allow it' counts for the one request that waits, also after other news", async () => {
  const parts = await asksFor({ scope: "thread", covers: [] });
  await otherNews(parts);
  const before = parts.director.announceCalls.length;
  parts.director.nextDecision(makeDecision({ kind: "approval", allow: "unclear", addressed: 0.95 }));
  await aloud(parts.rightu, parts.ears, "allow it");
  assert.deepEqual(parts.calls(), [["a", "p1", true]]);
  assert.equal(parts.director.announceCalls.length, before, "it was read out again");
});

test("98. a plain 'yeah' after other news gets a short question, and not the whole request again", async () => {
  const parts = await asksFor({ scope: "thread", covers: [] });
  await otherNews(parts);
  const before = parts.director.announceCalls.length;
  parts.director.nextDecision(makeDecision({ kind: "talk", allow: "unclear", addressed: 0.95 }));
  await aloud(parts.rightu, parts.ears, "yeah");
  assert.deepEqual(parts.calls(), []);
  assert.equal(parts.rightu.view.said, "Allow Storage to go on? Yes or no.");
  parts.director.nextDecision(makeDecision({ kind: "approval", allow: "yes", addressed: 0.95 }));
  await aloud(parts.rightu, parts.ears, "yes");
  assert.deepEqual(parts.calls(), [["a", "p1", true]]);
  assert.equal(parts.director.announceCalls.length, before);
});

test("99. a request that was never read out is still read out first, whatever is said", async () => {
  const { connector, director, rightu, ears } = setup();
  rightu.mute(false);
  const pending = { kind: "approval" as const, id: "p9", title: "Run a command", detail: "rm -rf build" };
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes", addressed: 0.95 }));
  rightu.speechStart();
  connector.emitThread(makeThread({ id: "a", title: "Storage", status: "waiting", pending }));
  ears.nextText = "allow it";
  await rightu.speechEnd();
  assert.equal(connector.callsFor("approve").length, 0);
});

/** A request that is being read out, long enough to be cut off. Speaking it takes 4 s. */
async function beingRead(detail = "npm test", also: Thread[] = [], always?: { scope: "thread" | "project"; covers: string[] }) {
  const parts = setup();
  parts.voice.onSay = async (_text, audio) => audio(lasting(4000));
  parts.connector.emitThread(makeThread({ id: "a", title: "Storage", status: "waiting", pending: { kind: "approval", id: "p1", title: "Run a command", detail, ...(always && { always }) } }));
  await waitFor(() => parts.rightu.view.state === "speaking", 2000, "reading");
  for (const thread of also) parts.connector.emitThread(thread);
  const approved = () => parts.connector.callsFor("approve").map(({ args }) => args);
  return { ...parts, approved };
}

test("99b. a yes, no or 'allow it' with the key counts while the request is still being read out", async () => {
  await Promise.all(([["yes", "yes", false], ["Allow it.", "yes", false], ["பண்ணு பண்ணு", "yes", false], ["no", "no", false], ["yes", "yes", true]] as const).map(async ([text, allow, thread]) => {
    const { rightu, ears, director, approved } = await beingRead("npm test", thread ? [waiting("b", "p2")] : []);
    await sleep(1300);
    director.nextDecision(makeDecision({ kind: "approval", allow }));
    await holdAndRelease(rightu, ears, text);
    assert.deepEqual(approved(), [["a", "p1", allow === "yes"]], text);
    assert.equal(director.announceCalls.filter((event) => event.thread.id === "a").length, 1, `${text}: it was read out again`);
    rightu.close();
  }));
});

test("99c. cutting in with a yes to something that can't be undone gets one short question", async () => {
  const { rightu, ears, director, approved } = await beingRead("git push --force");
  await sleep(1300);
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  await holdAndRelease(rightu, ears, "allow it");
  assert.deepEqual(approved(), []);
  assert.equal(rightu.view.said, "Allow Storage to go on? Yes or no.");
  assert.equal(director.announceCalls.length, 1);
  await sleep(2500);
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  await holdAndRelease(rightu, ears, "yes");
  assert.deepEqual(approved(), [["a", "p1", true]]);
  rightu.close();
});

test("99d. a request that was cut off is not read out again: a tap keeps it quiet, other talk gets a short reminder", async () => {
  const tapped = await beingRead();
  await sleep(1300);
  tapped.rightu.press();
  await tapped.rightu.release();
  await sleep(200);
  assert.deepEqual([tapped.voice.sayCalls.length, tapped.rightu.view.card?.pending.id], [1, "p1"]);
  tapped.rightu.close();

  const { rightu, ears, director, voice } = await beingRead();
  await sleep(1300);
  voice.onSay = async (_text, audio) => audio(lasting(50));
  director.nextDecision(makeDecision({ kind: "status" }));
  await holdAndRelease(rightu, ears, "what are the others doing?");
  await waitFor(() => voice.sayCalls.at(-1) === "Allow Storage to go on? Yes or no.", 2000, "the reminder");
  assert.equal(director.announceCalls.length, 1);
  rightu.close();
});

test("99e. a yes in the first moment of a request does not count, it may be meant for the one before", async () => {
  const { rightu, ears, director, approved } = await beingRead();
  await sleep(100);
  director.nextDecision(makeDecision({ kind: "approval", allow: "yes" }));
  await holdAndRelease(rightu, ears, "yes");
  assert.deepEqual(approved(), []);
  rightu.close();
});

const YES = { kind: "approval", allow: "yes" } as const;
const asking = (id: string, pendingId: string, detail: string, title = "Storage") => makeThread({ id, title, status: "waiting", pending: { kind: "approval", id: pendingId, title: "Run a command", detail } });

test("99f. cutting in never allows another request than the one that is meant", async () => {
  await Promise.all([
    (async () => {
      const payments = asking("b", "p2", "npm test", "Payments");
      const { rightu, ears, director, approved } = await beingRead("npm test", [payments]);
      await sleep(1300);
      director.nextDecision(makeDecision({ ...YES, thread: payments, specific: true }));
      await holdAndRelease(rightu, ears, "allow the payments one");
      assert.deepEqual(approved(), [], "Storage was allowed, but Payments was meant");
      assert.equal(director.announceCalls.at(-1)?.thread.id, "b");
      rightu.close();
    })(),
    (async () => {
      const { rightu, ears, director, connector, approved } = await beingRead("git push --force");
      await sleep(1300);
      director.onUnderstand = async () => (connector.emitThread(asking("a", "p2", "rm -rf /data")), makeDecision(YES));
      await holdAndRelease(rightu, ears, "yes");
      const last = director.announceCalls.at(-1);
      assert.equal(last?.type === "approval" && last.detail, "rm -rf /data", "a new request was only asked about in short");
      assert.deepEqual(approved(), []);
      rightu.close();
    })(),
  ]);
});

test("99g. a question, talk in the room, or its own voice does not allow anything", async () => {
  const room = async (text: string, decision: Partial<Decision>, key: boolean, wait = 1300) => {
    const parts = await beingRead();
    await sleep(wait);
    parts.director.nextDecision(makeDecision(decision));
    await (key ? holdAndRelease(parts.rightu, parts.ears, text) : aloud(parts.rightu, parts.ears, text).catch(() => {}));
    assert.deepEqual(parts.approved(), [], text);
    parts.rightu.close();
  };
  await Promise.all([
    ...["What permission is this?", "Why does it need permission?", "Is this allowed by the sandbox?", "இது என்ன permission?"].map((text) => room(text, { kind: "question", allow: "unclear" }, true)),
    room("What permission is this?", { kind: "question", allow: "unclear" }, true, 2800),
    room("yeah sure", { kind: "talk", allow: "unclear", addressed: 0.45 }, false),
    (async () => {
      const { rightu, ears, director, voice, connector } = setup();
      voice.onSay = async (_text, audio) => audio(lasting(300));
      director.onAnnounce = async function* () { yield "It wants to run the tests."; yield "Should I allow it?"; };
      connector.emitThread(asking("a", "p1", "npm test"));
      await waitFor(() => rightu.view.state === "speaking", 2000, "reading");
      await waitIdle(rightu);
      director.nextDecision(makeDecision({ ...YES, addressed: 0.9 }));
      await aloud(rightu, ears, "Should I allow it?");
      assert.equal(connector.callsFor("approve").length, 0, "it answered itself");
      rightu.close();
    })(),
  ]);
});

test("99h. silence while the sound is late does not count as heard", async () => {
  const { rightu, ears, director, voice, connector } = setup();
  voice.onSay = async (_text, audio) => (audio(lasting(150)), await sleep(2500));
  connector.emitThread(asking("a", "p1", "npm test"));
  await sleep(1500);
  director.nextDecision(makeDecision(YES));
  await holdAndRelease(rightu, ears, "yes");
  assert.equal(connector.callsFor("approve").length, 0);
  rightu.close();
});

test("99i. 'always' needs its own yes, and is forgotten when that does not come", async () => {
  const start = async () => {
    const parts = await beingRead("npm test", [], { scope: "project", covers: ["npm"] });
    await sleep(1300);
    parts.voice.onSay = async (_text, audio) => audio(lasting(1500));
    parts.director.nextDecision(makeDecision({ ...YES, forThread: true }));
    await holdAndRelease(parts.rightu, parts.ears, "always allow it");
    assert.deepEqual(parts.approved(), []);
    return parts;
  };
  await Promise.all([
    (async () => {
      const { rightu, ears, director, approved } = await start();
      await sleep(1300);
      director.nextDecision(makeDecision(YES));
      await holdAndRelease(rightu, ears, "yes");
      assert.deepEqual(approved(), [["a", "p1", true, true]]);
      assert.equal(director.announceCalls.length, 1, "it was read out again");
      rightu.close();
    })(),
    (async () => {
      const { rightu, ears, director, voice, approved } = await start();
      await sleep(400);
      director.nextDecision(makeDecision({ kind: "status" }));
      await holdAndRelease(rightu, ears, "what are the others doing?");
      await waitFor(() => voice.sayCalls.at(-1) === "Allow Storage to go on? Yes or no.", 4000, "the reminder");
      await sleep(1300);
      director.nextDecision(makeDecision(YES));
      await holdAndRelease(rightu, ears, "yes");
      assert.equal(approved().length, 1);
      assert.ok(!approved()[0]![3], "it was allowed for good");
      rightu.close();
    })(),
  ]);
});

test("99j. the thread's next request is still read out, and a short question is never followed by the long one", async () => {
  await Promise.all([
    (async () => {
      const { rightu, ears, director, voice, connector } = await beingRead();
      await sleep(1300);
      connector.handlers.approve = async () => connector.emitThread(asking("a", "p2", "ls"));
      voice.onSay = async (_text, audio) => audio(lasting(50));
      director.nextDecision(makeDecision(YES));
      await holdAndRelease(rightu, ears, "yes");
      await waitFor(() => director.announceCalls.length === 2, 3000, "the next request");
      rightu.close();
    })(),
    (async () => {
      const { rightu, ears, director, approved } = await beingRead("git push --force");
      await sleep(1300);
      for (const wait of [500, 1300]) {
        director.nextDecision(makeDecision(YES));
        await holdAndRelease(rightu, ears, "yes");
        assert.equal(rightu.view.said, "Allow Storage to go on? Yes or no.");
        await sleep(wait);
      }
      director.nextDecision(makeDecision(YES));
      await holdAndRelease(rightu, ears, "yes");
      assert.deepEqual(approved(), [["a", "p1", true]]);
      assert.equal(director.announceCalls.length, 1);
      rightu.close();
    })(),
    (async () => {
      const { rightu, ears, director, voice } = await beingRead();
      await sleep(1300);
      director.nextDecision(makeDecision({ kind: "status" }));
      await holdAndRelease(rightu, ears, "what are the others doing?");
      await sleep(300);
      voice.onSay = async (_text, audio) => audio(lasting(50));
      rightu.press();
      await rightu.release(); // quiets the answer, and not the reminder that waits
      await waitFor(() => voice.sayCalls.at(-1) === "Allow Storage to go on? Yes or no.", 2000, "the reminder");
      rightu.close();
    })(),
  ]);
});

test("99k. a request that waited while somebody talked was not heard", async () => {
  await Promise.all([true, false].map(async (stillHeld) => {
    const { rightu, ears, director, voice, connector } = setup();
    voice.onSay = async (_text, audio) => audio(lasting(4000));
    director.onAnnounce = async function* () { await sleep(300); yield "It wants to delete everything."; };
    connector.emitThread(asking("a", "p1", "rm -rf /data"));
    await sleep(100);
    rightu.speechStart();
    ears.partial!("hello there my friend");
    await sleep(500);
    if (!stillHeld) {
      ears.nextText = "hello there my friend";
      director.nextDecision(makeDecision({ kind: "talk", addressed: 0.1 }));
      await rightu.speechEnd();
      await sleep(50);
    }
    director.nextDecision(makeDecision(YES));
    await holdAndRelease(rightu, ears, "yes");
    assert.equal(connector.callsFor("approve").length, 0);
    rightu.close();
  }));
});

test("99l. words about a permission are not a yes, and a name that is not known is asked about", async () => {
  await Promise.all([
    ...([["Repeat the permission", "repeat"], ["Explain this permission", "question"], ["Yeh kya permission hai", "question"], ["Sorry, which permission?", "talk"]] as const).flatMap(([text, kind]) => [1300, 2800].map(async (wait) => {
      const { rightu, ears, director, approved } = await beingRead();
      await sleep(wait);
      director.nextDecision(makeDecision({ kind, allow: "unclear" }));
      await holdAndRelease(rightu, ears, text);
      assert.deepEqual(approved(), [], text);
      rightu.close();
    })),
    ...[1300, 2800].map(async (wait) => {
      const { rightu, ears, director, approved } = await beingRead("npm test", [asking("b", "p2", "npm test", "Payments")]);
      await sleep(wait);
      director.nextDecision(makeDecision({ ...YES, specific: true }));
      await holdAndRelease(rightu, ears, "allow the paymince one");
      assert.deepEqual(approved(), []);
      assert.match(rightu.view.said, /Storage.*Payments|Payments.*Storage/);
      rightu.close();
    }),
  ]);
});

test("99m. after 'are you sure', 'once' is once, and a quick answer does not bring back the long text", async () => {
  await Promise.all(([["just allow it this once", "yes", 2800], ["yes", "yes", 500], ["no", "no", 500]] as const).map(async ([text, allow, wait]) => {
    const { rightu, ears, director, approved } = await beingRead("npm test", [], { scope: "project", covers: ["npm"] });
    await sleep(1300);
    director.nextDecision(makeDecision({ ...YES, forThread: true }));
    await holdAndRelease(rightu, ears, "always allow it");
    const sure = rightu.view.said;
    await sleep(wait);
    director.nextDecision(makeDecision({ kind: "approval", allow }));
    await holdAndRelease(rightu, ears, text);
    assert.equal(director.announceCalls.length, 1, "it was read out again");
    if (wait > 1000) assert.deepEqual(approved(), [["a", "p1", true]]);
    else {
      assert.deepEqual(approved(), []);
      if (allow === "yes") assert.equal(rightu.view.said, sure);
      else assert.notEqual(rightu.view.said, sure);
    }
    rightu.close();
  }));
});

test("99n. the Allow button in the middle of a request only says that it is allowed", async () => {
  const { rightu, voice, connector } = await beingRead();
  await sleep(1300);
  voice.onSay = async (_text, audio) => audio(lasting(100));
  connector.handlers.approve = async () => (await sleep(300), connector.emitThread(makeThread({ id: "a", title: "Storage" })));
  await rightu.approve("t3code:a", "p1", true);
  await sleep(100);
  assert.deepEqual(voice.sayCalls.slice(1), [ENGLISH.approved]);
  rightu.close();
});

test("99o. news goes on after somebody talked while the sound was arriving", async () => {
  const { rightu, ears, director, voice, connector } = setup();
  voice.onSay = async (_text, audio) => (audio(lasting(400)), await sleep(500), audio(lasting(200)));
  connector.emitThread(asking("a", "p1", "npm test"));
  await waitFor(() => rightu.view.state === "speaking", 2000, "reading");
  await sleep(200);
  rightu.speechStart();
  ears.partial!("hello there my friend");
  await sleep(700);
  ears.nextText = "hello there my friend";
  director.nextDecision(makeDecision({ kind: "talk", addressed: 0.1 }));
  await rightu.speechEnd();
  await sleep(600);
  connector.emitThread(asking("b", "p2", "ls", "Payments"));
  await waitFor(() => director.announceCalls.length === 2, 2500, "the next request");
  rightu.close();
});

test("99p. its own question in Hindi is not a yes, and the user's answer is", async () => {
  await Promise.all([[languageFor("hi-IN").lines.allowIt, 0], ["Allow करो", 1]].map(async ([text, times]) => {
    const { rightu, ears, director, voice, connector } = setup({ style: "local" });
    voice.onSay = async (_text, audio) => audio(lasting(300));
    director.onAnnounce = async function* () { yield "ये tests run करना चाहता है।"; yield languageFor("hi-IN").lines.allowIt; };
    connector.emitThread(asking("a", "p1", "npm test"));
    await waitFor(() => rightu.view.state === "speaking", 2000, "reading");
    await waitIdle(rightu);
    director.nextDecision(makeDecision({ ...YES, addressed: 0.9 }));
    await aloud(rightu, ears, String(text));
    assert.equal(connector.callsFor("approve").length, times, String(text));
    rightu.close();
  }));
});

test("99q. a remark with 'allow' or 'always' in it is not a yes", async () => {
  await Promise.all(["You always interrupt me", "It always asks this", "Allow me to think", "I'll allow it later", "Let me check before I allow it"].flatMap((text) => [1300, 2800].map(async (wait) => {
    const { rightu, ears, director, approved } = await beingRead();
    await sleep(wait);
    director.nextDecision(makeDecision({ kind: "talk", allow: "unclear" }));
    await holdAndRelease(rightu, ears, text);
    assert.deepEqual(approved(), [], text);
    rightu.close();
  })));
});

test("99r. 'yes' to 'do you mean this one or that one' allows neither", async () => {
  const { rightu, ears, director, voice, approved } = await beingRead("npm test", [asking("b", "p2", "npm test", "Payments")]);
  await sleep(2800);
  voice.onSay = async (_text, audio) => audio(lasting(100));
  for (const [text, more] of [["allow the paymince one", { specific: true }], ["yes", {}]] as const) {
    director.nextDecision(makeDecision({ ...YES, ...more }));
    await holdAndRelease(rightu, ears, text);
  }
  assert.deepEqual(approved(), []);
  rightu.close();
});

test("99s. the Allow button for a request that is gone does not lose the next one", async () => {
  const { rightu, director, voice, connector } = await beingRead();
  await sleep(1300);
  voice.onSay = async (_text, audio) => audio(lasting(50));
  connector.emitThread(asking("a", "p2", "ls"));
  await rightu.approve("t3code:a", "p1", true);
  assert.equal(connector.callsFor("approve").length, 0);
  await waitFor(() => director.announceCalls.length === 2, 3000, "the next request");
  rightu.close();
});

test("99t. once cut off, a request is never read out in full again", async () => {
  const after = async (first: (parts: Awaited<ReturnType<typeof beingRead>>) => Promise<unknown>) => {
    const parts = await beingRead("git push --force", [], { scope: "project", covers: ["git push"] });
    await sleep(1300);
    await first(parts);
    await sleep(100);
    parts.director.nextDecision(makeDecision(YES));
    await holdAndRelease(parts.rightu, parts.ears, "yes");
    assert.equal(parts.director.announceCalls.length, 1);
    assert.deepEqual(parts.approved(), []);
    assert.equal(parts.rightu.view.said, "Allow Storage to go on? Yes or no.");
    parts.rightu.close();
  };
  await Promise.all([
    after(async ({ rightu }) => (rightu.press(), rightu.release())),
    after(({ rightu, ears }) => holdAndRelease(rightu, ears, "")),
  ]);
});

test("100. 'change the model' without a name is asked about, and nothing is sent", async () => {
  const { connector, director, rightu, ears } = setup();
  able(connector);
  const thread = makeThread({ id: "a", title: "Check version", status: "failed" });
  connector.emitThread(thread);
  rightu.focus(thread.key);
  director.picked = { named: false, model: null, effort: null };
  director.nextDecision(makeDecision({ kind: "follow_up", model: true, task: false, addressed: 0.95 }));
  await aloud(rightu, ears, "can you change the model then");
  assert.equal(connector.callsFor("send").length, 0);
  assert.match(rightu.view.said, /Which model\? T3 Code has .*DeepSeek/);
});

test("101. a recording of its own voice is ignored", async () => {
  const { connector, director, rightu, ears } = setup();
  const thread = makeThread({ id: "a", title: "Storage", status: "finished" });
  connector.emitThread(thread);
  director.nextDecision(makeDecision({ kind: "follow_up", thread, specific: true, task: false, addressed: 0.95 }));
  await aloud(rightu, ears, "open the storage thread");
  director.nextDecision(makeDecision({ kind: "stop", addressed: 0.95 }));
  await aloud(rightu, ears, "stop");
  const asked = director.understandCalls.length;
  await aloud(rightu, ears, "Okay, Storage. What should it do? Nothing is running right now.");
  assert.equal(director.understandCalls.length, asked);
});

test("102. the answer to a question may be one of the names in it", async () => {
  const { connector, director, rightu, ears } = setup();
  const calls = able(connector);
  const thread = makeThread({ id: "a", title: "Check version", status: "failed" });
  connector.emitThread(thread);
  rightu.focus(thread.key);
  director.nextDecision(makeDecision({ kind: "follow_up", model: true, task: false, addressed: 0.95 }));
  director.picked = { named: false, model: null, effort: null };
  await aloud(rightu, ears, "can you change the model then");
  director.picked = { named: true, model: MODELS[0]!, effort: null };
  director.nextDecision(makeDecision({ kind: "talk", model: true, task: false, addressed: 0.95 }));
  await aloud(rightu, ears, "DeepSeek V4.1 Flash");
  assert.deepEqual(calls, [["useModel", "a", { model: "go/flash", effort: "low" }]]);
});

const SAME = [
  { id: "opencode/hyper/flash-1214", name: "DeepSeek V4.1 Flash 1214", provider: "hyper", efforts: [] },
  { id: "opencode/opencode-go/flash", name: "DeepSeek V4.1 Flash 1214", provider: "opencode-go", efforts: [] },
  { id: "opencode/openrouter/flash", name: "DeepSeek V4.1 Flash 1214", provider: "openrouter", efforts: [] },
  { id: "claudeAgent/opus", name: "Claude Opus 5.6", provider: "claudeAgent", efforts: [] },
];
function failing(list = SAME) {
  const parts = setup();
  const calls = able(parts.connector);
  Object.assign(parts.connector, { models: async () => ({ list, now: { model: list[0]!.id }, usual: ["hyper", "opencode-go"] }) });
  const old = makeThread({ id: "old", title: "Check t3 code version", status: "failed", updatedAt: Date.now() - 900_000 });
  const now = makeThread({ id: "now", title: "Check t3 code version", status: "failed", updatedAt: Date.now() });
  parts.connector.emitThread(old);
  parts.connector.emitThread(now);
  parts.rightu.focus(now.key);
  return { ...parts, calls, old, now };
}

test("103. asking which providers have a model only tells, and naming one then changes it", async () => {
  const { rightu, ears, director, connector, calls } = failing();
  director.nextDecision(makeDecision({ kind: "question", model: true, lists: true, task: false, addressed: 0.95 }));
  await aloud(rightu, ears, "what DeepSeek V4.1 Flash providers are available in T3 Code");
  assert.deepEqual(calls, []);
  assert.equal(connector.callsFor("send").length, 0);
  assert.equal(rightu.view.said, "T3 Code has DeepSeek V4.1 Flash 1214 from Hyper, OpenCode Go and OpenRouter. Check t3 code version uses DeepSeek V4.1 Flash 1214 from Hyper.");
  director.nextDecision(makeDecision({ kind: "follow_up", task: true, addressed: 0.95 }));
  await aloud(rightu, ears, "use the OpenCode Go one");
  assert.deepEqual(calls, [["useModel", "now", { model: "opencode/opencode-go/flash" }]]);
  assert.equal(rightu.view.said, "Check t3 code version now uses DeepSeek V4.1 Flash 1214 from OpenCode Go.");
});

test("104. after a list, other work is not taken for a choice", async () => {
  const { rightu, ears, director, connector, calls } = failing();
  director.nextDecision(makeDecision({ kind: "question", model: true, lists: true, task: false, addressed: 0.95 }));
  await aloud(rightu, ears, "what DeepSeek V4.1 Flash providers are available");
  director.nextDecision(makeDecision({ kind: "follow_up", task: true, addressed: 0.95 }));
  await aloud(rightu, ears, "thanks, run the tests");
  assert.deepEqual(calls, []);
  assert.equal(connector.callsFor("send").length, 1);
});

test("105. with several other providers it asks which one", async () => {
  const { rightu, ears, director, calls, connector } = failing();
  director.picked = { named: true, model: null, effort: null, providers: [SAME[1]!, SAME[2]!] };
  director.nextDecision(makeDecision({ kind: "follow_up", model: true, task: false, addressed: 0.95 }));
  await aloud(rightu, ears, "change the provider");
  assert.equal(rightu.view.said, "DeepSeek V4.1 Flash 1214 also comes from OpenCode Go and OpenRouter. Which one?");
  director.nextDecision(makeDecision({ kind: "talk", task: true, addressed: 0.95 }));
  await aloud(rightu, ears, "OpenCode Go");
  assert.deepEqual(calls, [["useModel", "now", { model: "opencode/opencode-go/flash" }]]);
  assert.equal(connector.callsFor("send").length, 0);
});

test("106. 'the same thread' is the current one, and two threads with one name are not asked about", async () => {
  const { rightu, ears, director, connector, old, now } = failing();
  const send = async (text: string, more: Partial<Decision>) => {
    director.nextDecision(makeDecision({ kind: "follow_up", task: true, specific: true, maybe: [old, now], addressed: 0.95, ...more }));
    await aloud(rightu, ears, text);
    return connector.callsFor("send").at(-1)?.args[0];
  };
  assert.equal(await send("in the same thread, check the T3 Code version", {}), "now");
  assert.equal(await send("tell the check T3 Code version thread to go on", {}), "now");
  assert.equal(await send("tell the check T3 Code version thread to go on", { thread: old }), "now");
  assert.equal(connector.callsFor("send").length, 3);
  const docs = makeThread({ id: "docs", title: "Install guide", status: "finished" });
  connector.emitThread(docs);
  rightu.focus(docs.key);
  assert.equal(await send("tell the check T3 Code version thread to go on", {}), "now", "elsewhere, it is the latest");
});
