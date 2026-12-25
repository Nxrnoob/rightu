// Ties everything together: listens while the key is held, acts on what was said,
// and tells the user about their threads without talking over them.
import type { Announcement, Decision, Director } from "./director.ts";
import { Emitter } from "./emitter.ts";
import { phrase, styleOf, type Phrase, type Style } from "./phrases.ts";
import { SarvamError, type ChatMessage } from "./sarvam/api.ts";
import { VOICE_RATE } from "./sarvam/voice.ts";
import type { AgentName, Answers, Connector, Pending, Project, Question, Thread } from "./types.ts";

export type State = "idle" | "listening" | "thinking" | "speaking";

export interface Card {
  thread: { key: string; title: string; app: string; project: string };
  pending: Pending;
  /** For a request with several questions, the one being asked now. */
  question: Question | null;
}

export interface View {
  state: State;
  muted: boolean;
  /** What the user is saying, or said last. */
  heard: string;
  /** What Rightu is saying, or said last. */
  said: string;
  /** The last instruction passed to an agent. */
  sent: { text: string; to: string } | null;
  card: Card | null;
  threads: { key: string; title: string; app: string; project: string; status: Thread["status"]; focused: boolean }[];
  connections: { agent: AgentName; label: string; up: boolean }[];
  problem: string | null;
}

export interface RightuEvents {
  view: (view: View) => void;
  /** 24 kHz mono PCM to play now. */
  audio: (pcm: Buffer) => void;
  /** Stop playing at once. */
  hush: () => void;
  /** How long each step took, counted from when the key went up. */
  timing: (step: "heard" | "understood" | "sound", ms: number) => void;
}

/** The parts of Ears and Voice that Rightu needs, so tests can stand in for them. */
export interface Listening {
  begin(partial?: (text: string) => void): Promise<string>;
  audio(pcm: Uint8Array): void;
  end(): void;
  cancel(): void;
  setTerms(terms: string[]): void;
}
export interface Speaking {
  say(text: string, audio: (pcm: Buffer) => void): Promise<void>;
  hush(): void;
}

export interface RightuOptions {
  ears: Listening;
  voice: Speaking;
  director: Director;
  connectors: Connector[];
  /** Words to listen for in a project folder. */
  termsFor?: (project: Project | null, titles: string[], names: string[]) => Promise<string[]>;
  defaultAgent?: AgentName;
  style?: Style;
  muted?: boolean;
  /** Shorter waits, for tests. */
  pace?: { gap: number; progressHold: number; progressEvery: number };
}

interface Asked {
  card: Card;
  /** The user has heard this request, and it was the last thing they heard about. Only then can a "yes" count. */
  heard: boolean;
}

interface Turn {
  started: number;
  words: Promise<string>;
  /** What was being asked at that moment. Later requests never take its place. */
  asked: Asked | null;
  /** The words have arrived, so a new press can no longer lose them. */
  heard: boolean;
}

type News = { key: string; type: Announcement["type"]; text?: string; at: number; tries?: number };

const URGENCY: Record<News["type"], number> = { approval: 0, question: 0, failed: 1, finished: 1, progress: 2 };
/** Below this the model is guessing, and a wrong guess could start or stop real work. */
const SURE_ENOUGH = 0.5;
/** More than about this many and Saaras starts missing them again (see test/live/terms.ts). */
const EAR_TERMS = 12;
const UNFINISHED_MS = 60_000;
/** A press shorter than this only silences Rightu. */
const TAP_MS = 250;

export class Rightu extends Emitter<RightuEvents> {
  #o: RightuOptions;
  #threads = new Map<string, Thread>();
  #connectors = new Map<AgentName, { connector: Connector; up: boolean; loaded: boolean }>();
  #state: State = "idle";
  #heard = "";
  #said = "";
  #sent: View["sent"] = null;
  #problem: string | null = null;
  #muted: boolean;
  #style: Style;
  #history: ChatMessage[] = [];
  #focus: string | null = null;

  #news: News[] = [];
  #newsTimer: NodeJS.Timeout | undefined;
  #pace: { gap: number; progressHold: number; progressEvery: number };
  /** Requests the user has been told about, newest last. */
  #told: string[] = [];
  #answers = new Map<string, Answers>();
  #lastProgress = 0;

  #speech: AbortController | null = null;
  #playingUntil = 0;
  #turn: Turn | null = null;
  #terms: string[] = [];
  /** Goes up on every "stop", so work that was still being written down is dropped. */
  #stops = 0;
  #writing = 0;
  /** A request that Rightu answered with "which project?" or "which thread?". */
  #unfinished: { kind: "new_task" | "stop"; text: string; at: number } | null = null;
  #closed = false;
  /** When the key went up, until the first sound comes back. */
  #waitingSince = 0;

  constructor(options: RightuOptions) {
    super();
    this.#o = options;
    this.#muted = options.muted ?? false;
    this.#style = options.style ?? "hinglish";
    this.#pace = options.pace ?? { gap: 500, progressHold: 4000, progressEvery: 30_000 };
    for (const connector of options.connectors) this.#attach(connector);
  }

  get view(): View {
    const app = (thread: Thread) => this.#connectors.get(thread.agent)?.connector.label ?? thread.agent;
    return {
      state: this.#state,
      muted: this.#muted,
      heard: this.#heard,
      said: this.#said,
      sent: this.#sent,
      card: this.#card(),
      threads: this.#recent().map((thread) => ({
        key: thread.key,
        title: thread.title,
        app: app(thread),
        project: thread.projectName,
        status: thread.status,
        focused: thread.key === this.#focus,
      })),
      connections: [...this.#connectors.values()].map(({ connector, up }) => ({ agent: connector.agent, label: connector.label, up })),
      problem: this.#problem,
    };
  }

  /** The key went down. */
  press(): void {
    // While an earlier request is still being carried out, a new one can start.
    if (this.#turn && !this.#turn.heard) return;
    const asked = this.#asked();
    const words = this.#o.ears.begin((text) => {
      this.#heard = text;
      this.#show();
    });
    words.catch(() => {});
    // Set before going quiet, so that no waiting news can start in between.
    this.#turn = { started: Date.now(), words, asked, heard: false };
    this.#quiet();
    this.#heard = "";
    this.#problem = null;
    this.#set("listening");
  }

  audio(pcm: Uint8Array): void {
    if (this.#state === "listening") this.#o.ears.audio(pcm);
  }

  /** The key went up. Resolves when what was said has been dealt with. */
  async release(): Promise<void> {
    const turn = this.#turn;
    if (!turn || this.#state !== "listening") return;
    if (Date.now() - turn.started < TAP_MS) return this.cancel();
    this.#set("thinking");
    this.#waitingSince = Date.now();
    this.#o.ears.end();
    try {
      const text = await turn.words;
      turn.heard = true;
      this.#time("heard");
      if (this.#turn !== turn) return;
      if (!text) {
        this.#problem = "I didn't hear anything.";
        return;
      }
      await this.#hear(text, turn.asked);
    } catch (error) {
      this.#fail(error);
    } finally {
      this.#endTurn(turn);
    }
  }

  cancel(): void {
    if (!this.#turn || this.#turn.heard) return this.#quiet();
    this.#o.ears.cancel();
    this.#endTurn(this.#turn);
  }

  /**
   * The same as speaking, but typed. Any program on this computer can do this, including a
   * coding agent, so it can never answer a permission request.
   */
  async say(text: string): Promise<void> {
    if (this.#turn) this.cancel();
    const asked = this.#asked();
    const turn: Turn = { started: Date.now(), words: Promise.resolve(text), asked: asked?.card.pending.kind === "approval" ? null : asked, heard: true };
    this.#turn = turn;
    this.#quiet();
    this.#problem = null;
    this.#set("thinking");
    try {
      await this.#hear(text, turn.asked);
    } catch (error) {
      this.#fail(error);
    } finally {
      this.#endTurn(turn);
    }
  }

  close(): void {
    this.#closed = true;
    clearTimeout(this.#newsTimer);
    this.#news = [];
    this.#speech?.abort();
  }

  mute(muted: boolean): void {
    this.#muted = muted;
    if (muted) this.#quiet();
    this.#show();
  }

  focus(key: string): void {
    this.#setFocus(this.#threads.get(key) ?? null);
    this.#show();
  }

  /** The Allow and Don't allow buttons. */
  async approve(key: string, pendingId: string, allow: boolean): Promise<void> {
    this.#quiet();
    await this.#decide(key, pendingId, allow).catch((error) => this.#fail(error));
  }

  /** Options picked by clicking. */
  async pick(key: string, pendingId: string, labels: string[]): Promise<void> {
    this.#quiet();
    const card = this.#cardFor(this.#threads.get(key));
    if (card?.pending.id === pendingId && card.question) await this.#answer(card, labels).catch((error) => this.#fail(error));
  }

  // --- What the user said ---

  async #hear(text: string, asked: Asked | null): Promise<void> {
    this.#heard = text;
    this.#style = styleOf(text);
    this.#show();
    const threads = this.#recent();
    const focus = this.#focused();
    const card = asked?.card;
    const askedThread = card && this.#threads.get(card.thread.key);
    const decision = await this.#o.director.understand({
      text,
      focus,
      asked: card && askedThread ? { thread: askedThread, pending: card.pending, ...(card.question && { question: card.question }) } : null,
      threads,
      projects: this.#projects().map(({ project }) => project),
      agents: [...this.#connectors.values()].filter(({ up }) => up).map(({ connector }) => ({ agent: connector.agent, label: connector.label })),
      lastSpoken: this.#said || null,
    });
    this.#time("understood");
    const history = [...this.#history];
    this.#remember("user", text);
    try {
      await this.#act(text, decision, asked, history);
    } catch (error) {
      this.#fail(error);
      // They may already have heard "okay", so a failure has to be heard too.
      if (!(error instanceof SarvamError)) await this.#speak("failed");
    }
  }

  async #act(text: string, decision: Decision, asked: Asked | null, history: ChatMessage[]): Promise<void> {
    const focus = this.#focused();
    if (decision.kind === "talk" && !decision.toRightu) return;
    // "In the shop app" finishes the request from a moment ago.
    const earlier = this.#unfinished;
    this.#unfinished = null;
    if (earlier && Date.now() - earlier.at < UNFINISHED_MS) {
      if (earlier.kind === "new_task" && decision.project && text.length < 60) return this.#start(earlier.text, decision, history);
      if (earlier.kind === "stop" && (decision.thread || decision.all) && text.length < 60) return this.#stop(decision, focus, earlier.text);
    }
    if (decision.sure < SURE_ENOUGH) return this.#speak("notSure");

    // "Allow the payments one" is about that thread, not the one on screen.
    let card = asked?.card ?? null;
    let heard = asked?.heard ?? false;
    if (card && decision.thread && decision.thread.key !== card.thread.key && (decision.kind === "approval" || decision.kind === "answer")) {
      card = this.#cardFor(this.#threads.get(decision.thread.key));
      heard = false;
      if (!card) return this.#speak("changed");
    }

    // "Yes, and also run the linter" both answers and adds to the task.
    if (card?.pending.kind === "approval" && decision.allow !== "unclear" && ["approval", "talk", "follow_up"].includes(decision.kind)) {
      if (!heard) return this.#ask(card);
      await this.#decide(card.thread.key, card.pending.id, decision.allow === "yes");
      if (decision.kind !== "follow_up") return;
    }

    switch (decision.kind) {
      case "approval":
        return card && !heard ? this.#ask(card) : this.#speak("approvalAgain");
      case "answer": {
        if (!card?.question) return this.#speak("notSure");
        // The options were for another question.
        if (card !== asked?.card) return this.#ask(card);
        const labels = [...decision.picked];
        if (decision.ownAnswer && (!labels.length || card.question.multiple)) labels.push(await this.#o.director.instruction(text, history, this.#terms));
        if (!labels.length) return this.#speak("answerAgain");
        return this.#answer(card, labels);
      }
      case "new_task":
        return this.#start(text, decision, history);
      case "follow_up":
      case "redirect": {
        const thread = decision.thread ?? focus;
        if (!thread) return this.#start(text, decision, history);
        this.#acknowledge(decision.kind === "redirect" ? "redirected" : "sent");
        const instruction = await this.#write(() => this.#o.director.instruction(text, history, this.#terms));
        if (instruction === null) return;
        const connector = this.#connector(thread.agent);
        this.#setFocus(thread);
        this.#dropNews(thread.key);
        await (decision.kind === "redirect" ? connector.redirect(thread.id, instruction) : connector.send(thread.id, instruction));
        this.#sent = { text: instruction, to: thread.title };
        return this.#show();
      }
      case "stop":
        return this.#stop(decision, focus, text);
      case "repeat":
        return this.#speakText(this.#lastSaid() ?? phrase("nothingRunning", this.#style));
      case "status":
      case "talk":
        return this.#status(text, decision, history);
    }
  }

  async #start(text: string, decision: Decision, history: ChatMessage[]): Promise<void> {
    const place = this.#place(decision);
    if (typeof place === "string") {
      if (place === "whichProject") this.#unfinished = { kind: "new_task", text, at: Date.now() };
      return this.#speak(place);
    }
    this.#acknowledge("started");
    const written = await this.#write(() =>
      Promise.all([this.#o.director.instruction(text, history, this.#terms), this.#o.director.title(text).catch(() => "Voice task")]),
    );
    if (!written) return;
    const [instruction, title] = written;
    const stops = this.#stops;
    const id = await place.connector.start({ projectId: place.project.id, title, text: instruction });
    // "Stop" was said while the thread was being created.
    if (stops !== this.#stops) return place.connector.stop(id);
    this.#focus = `${place.connector.agent}:${id}`;
    this.#sent = { text: instruction, to: title };
    this.#lastProgress = Date.now();
    this.#show();
  }

  /** Runs the writing step. Gives null if the user said stop in the meantime. */
  async #write<T>(write: () => Promise<T>): Promise<T | null> {
    const stops = this.#stops;
    this.#writing++;
    try {
      const written = await write();
      return stops === this.#stops ? written : null;
    } finally {
      this.#writing--;
    }
  }

  /** Where new work goes: the app and project the user named, else their main app and the project they are in. */
  #place(decision: Decision): { connector: Connector; project: Project } | Phrase {
    const all = this.#projects();
    if (!all.length) return [...this.#connectors.values()].some(({ up }) => up) ? "noProject" : "notConnected";
    const agent = decision.agent ?? this.#o.defaultAgent;
    const main = all.filter(({ connector }) => connector.agent === agent);
    // An app the user asked for by name is never swapped for another one.
    const places = decision.agent ? main : [...main, ...all.filter((place) => !main.includes(place))];
    const at = (path: string | undefined) => places.find(({ project }) => project.path === path);

    if (decision.project) {
      const { name, path } = decision.project;
      const named = at(path) ?? places.find(({ project }) => project.name === name);
      if (named) return named;
    }
    const pathOf = (thread: Thread | null) => all.find(({ connector, project }) => connector.agent === thread?.agent && project.id === thread.projectId)?.project.path;
    const latest = [...this.#threads.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    const inMain = latest.find((thread) => thread.agent === agent);
    const place = at(pathOf(this.#focused())) ?? at(pathOf(inMain ?? null)) ?? at(pathOf(latest[0] ?? null));
    if (place) return place;
    if (main.length === 1) return main[0]!;
    return places.length === 1 ? places[0]! : places.length ? "whichProject" : "noProject";
  }

  async #stop(decision: Decision, focus: Thread | null, text: string): Promise<void> {
    const busy = (thread: Thread | null | undefined) => thread?.status === "running" || thread?.status === "waiting";
    const running = [...this.#threads.values()].filter(busy);
    const wasWriting = this.#writing > 0;
    this.#stops++;
    if (!running.length) return this.#speak(wasWriting ? "stopped" : "nothingRunning");
    const named = decision.thread ?? (busy(focus) ? focus : running.length === 1 ? running[0]! : null);
    const targets = decision.all ? running : named ? [named] : [];
    if (!targets.length) {
      if (!wasWriting) this.#unfinished = { kind: "stop", text, at: Date.now() };
      return this.#speak(wasWriting ? "stopped" : "whichThread");
    }
    if (!targets.some(busy)) return this.#speak("nothingRunning");
    await Promise.all(targets.map((thread) => (this.#dropNews(thread.key), this.#connector(thread.agent).stop(thread.id))));
    return this.#speak("stopped");
  }

  async #status(text: string, decision: Decision, history: ChatMessage[]): Promise<void> {
    if (decision.kind === "status" && ![...this.#connectors.values()].some(({ up }) => up)) return this.#speak("notConnected");
    const thread = decision.thread ?? this.#focused();
    if (decision.thread) this.#setFocus(decision.thread);
    if (thread && !thread.lastReply && thread.status !== "running") {
      const lastReply = await this.#connector(thread.agent).lastReply(thread.id).catch(() => null);
      if (lastReply) this.#threads.set(thread.key, { ...(this.#threads.get(thread.key) ?? thread), lastReply });
    }
    const speech = this.#beginSpeech();
    return this.#speakAll(this.#o.director.reply(text, this.#recent(), thread && (this.#threads.get(thread.key) ?? thread), history, this.#style, speech.signal), speech);
  }

  async #decide(key: string, pendingId: string, allow: boolean): Promise<void> {
    const thread = this.#threads.get(key);
    if (thread?.pending?.id !== pendingId) return this.#speak("changed");
    await this.#connector(thread.agent).approve(thread.id, pendingId, allow);
    this.#setFocus(thread);
    return this.#speak(allow ? "approved" : "denied");
  }

  async #answer(card: Card, labels: string[]): Promise<void> {
    const thread = this.#threads.get(card.thread.key);
    if (card.pending.kind !== "question" || !card.question) return;
    if (!thread || thread.pending?.id !== card.pending.id) return this.#speak("changed");
    const answers = { ...this.#answers.get(card.pending.id), [card.question.id]: labels };
    this.#answers.set(card.pending.id, answers);
    this.#setFocus(thread);
    const next = card.pending.questions.find((question) => !(question.id in answers));
    if (next) {
      this.#tell({ key: thread.key, type: "question", at: Date.now() });
      return this.#show();
    }
    try {
      await this.#connector(thread.agent).answer(thread.id, card.pending.id, answers);
    } finally {
      // Also when it fails, so that it can be answered again.
      this.#answers.delete(card.pending.id);
    }
    return this.#speak("answered");
  }

  // --- What the agents did ---

  #attach(connector: Connector): void {
    const link = { connector, up: false, loaded: false };
    this.#connectors.set(connector.agent, link);
    connector.on("connection", (up) => {
      link.up = up;
      if (up) {
        // Threads that arrive before this were there already, so they are not news.
        link.loaded = true;
        this.#refreshTerms();
      }
      this.#show();
    });
    connector.on("thread", (thread) => this.#update(thread, link.loaded));
    connector.on("gone", (key) => {
      this.#threads.delete(key);
      this.#dropNews(key);
      if (this.#focus === key) this.#focus = null;
      this.#show();
    });
    connector.on("progress", (key, text) => this.#progress(key, text));
  }

  #update(thread: Thread, isNews: boolean): void {
    const before = this.#threads.get(thread.key);
    this.#threads.set(thread.key, thread);
    if (!thread.pending || thread.pending.id !== before?.pending?.id) this.#news = this.#news.filter((news) => news.key !== thread.key || !["approval", "question"].includes(news.type));
    if (thread.pending && thread.pending.id !== before?.pending?.id) {
      if (isNews) this.#tell({ key: thread.key, type: thread.pending.kind, at: Date.now() });
    } else if (isNews && before && (before.status === "running" || before.status === "waiting")) {
      if (thread.status === "finished" || thread.status === "failed") {
        this.#dropNews(thread.key);
        this.#tell({ key: thread.key, type: thread.status, at: Date.now() });
      } else if (thread.status === "stopped") this.#dropNews(thread.key);
    }
    this.#show();
  }

  /** Held for a moment: if the agent finishes or asks something right after, that is what matters. */
  #progress(key: string, text: string): void {
    if (key !== this.#focus || Date.now() - this.#lastProgress < this.#pace.progressEvery) return;
    this.#news = this.#news.filter((news) => news.type !== "progress");
    this.#tell({ key, type: "progress", text, at: Date.now() + this.#pace.progressHold });
  }

  #tell(news: News): void {
    this.#news.push(news);
    this.#news.sort((a, b) => URGENCY[a.type] - URGENCY[b.type] || a.at - b.at);
    this.#nextNews();
  }

  #dropNews(key: string): void {
    this.#news = this.#news.filter((news) => news.key !== key);
  }

  #nextNews(): void {
    clearTimeout(this.#newsTimer);
    if (this.#closed || !this.#news.length || this.#turn || this.#speech) return;
    const now = Date.now();
    const wait = Math.max(this.#playingUntil + this.#pace.gap - now, 0);
    const news = this.#news.find((item) => item.at <= now + wait);
    if (!news || wait > 0) {
      const next = wait || Math.min(...this.#news.map((item) => item.at)) - now;
      this.#newsTimer = setTimeout(() => this.#nextNews(), Math.max(next, 20));
      return;
    }
    this.#news.splice(this.#news.indexOf(news), 1);
    const event = this.#announcement(news);
    if (!event) return this.#nextNews();
    void this.#announce(event, news);
  }

  /** Builds the news from how things are now, or drops it if it is out of date. */
  #announcement(news: News): Announcement | null {
    const thread = this.#threads.get(news.key);
    if (!thread) return null;
    switch (news.type) {
      case "approval":
        return thread.pending?.kind === "approval" ? { type: "approval", thread, title: thread.pending.title, detail: thread.pending.detail } : null;
      case "question": {
        const question = this.#cardFor(thread)?.question;
        return question ? { type: "question", thread, question } : null;
      }
      case "finished":
      case "failed":
        return { type: news.type, thread };
      case "progress":
        return thread.status === "running" && news.text ? { type: "progress", thread, text: news.text } : null;
    }
  }

  async #announce(event: Announcement, news: News): Promise<void> {
    const { thread } = event;
    if (event.type === "progress") this.#lastProgress = Date.now();
    const speech = this.#beginSpeech();
    let heard = false;
    // The talk moves to this thread only once the user can hear it.
    const onHeard = () => {
      heard = true;
      if (thread.pending) this.#told = [...this.#told.filter((id) => id !== thread.pending!.id), thread.pending.id].slice(-50);
      this.#setFocus(this.#threads.get(thread.key) ?? thread);
    };
    const failed = await this.#speakAll(this.#o.director.announce(event, this.#style, speech.signal), speech, onHeard).then(
      () => false,
      (error) => (this.#fail(error), true),
    );
    // Cut off before the first word, or Sarvam failed: it is still news.
    const tries = (news.tries ?? 0) + (failed ? 1 : 0);
    if (!heard && event.type !== "progress" && tries < 3 && !this.#news.some((item) => item.key === news.key)) {
      this.#tell({ ...news, tries, at: failed ? Date.now() + 5000 : news.at });
    }
  }

  /** Reads a request out before it can be answered. */
  async #ask(card: Card): Promise<void> {
    const news: News = { key: card.thread.key, type: card.pending.kind, at: Date.now() };
    const event = this.#announcement(news);
    if (!event) return this.#speak("changed");
    this.#news = this.#news.filter((item) => item.key !== card.thread.key);
    return this.#announce(event, news);
  }

  /** What a "yes" would answer right now. */
  #asked(): Asked | null {
    const card = this.#card();
    return card && { card, heard: this.#told.includes(card.pending.id) && this.#focus === card.thread.key };
  }

  /** The request on screen. It is also what a spoken "yes" answers. */
  #card(): Card | null {
    const waiting = [...this.#threads.values()].filter((thread) => thread.pending);
    const rank = (thread: Thread) => this.#told.indexOf(thread.pending!.id);
    const focus = waiting.find((thread) => thread.key === this.#focus);
    return this.#cardFor(focus ?? waiting.sort((a, b) => rank(b) - rank(a) || a.updatedAt - b.updatedAt)[0]);
  }

  #cardFor(thread: Thread | undefined): Card | null {
    if (!thread?.pending) return null;
    const { pending } = thread;
    const done = this.#answers.get(pending.id) ?? {};
    return {
      thread: { key: thread.key, title: thread.title, app: this.#connectors.get(thread.agent)?.connector.label ?? thread.agent, project: thread.projectName },
      pending,
      question: pending.kind === "question" ? (pending.questions.find((question) => !(question.id in done)) ?? null) : null,
    };
  }

  // --- Speaking ---

  async #speak(name: Phrase): Promise<void> {
    return this.#speakText(phrase(name, this.#style));
  }

  /** Said straight away, while the work it is about carries on. */
  #acknowledge(name: Phrase): void {
    this.#speak(name).catch((error) => this.#fail(error));
  }

  async #speakText(text: string): Promise<void> {
    const speech = this.#beginSpeech();
    return this.#speakAll([text], speech);
  }

  #beginSpeech(): AbortController {
    this.#speech?.abort();
    this.#speech = new AbortController();
    return this.#speech;
  }

  async #speakAll(sentences: Iterable<string> | AsyncIterable<string>, speech: AbortController, onHeard?: () => void): Promise<void> {
    const lines: Promise<void>[] = [];
    let said = "";
    try {
      for await (const sentence of sentences) {
        if (speech.signal.aborted) return;
        said = said ? `${said} ${sentence}` : sentence;
        this.#said = said;
        this.#show();
        // Never talk over the user. They can still read it.
        if (this.#state === "listening") continue;
        if (this.#muted) {
          onHeard?.();
          onHeard = undefined;
          continue;
        }
        const play = (pcm: Buffer) => {
          if (!this.#play(pcm, speech)) return;
          onHeard?.();
          onHeard = undefined;
        };
        lines.push(this.#o.voice.say(sentence, play));
        lines.at(-1)!.catch(() => {});
      }
      await Promise.all(lines);
    } catch (error) {
      if (!speech.signal.aborted) throw error;
    } finally {
      if (said) this.#remember("assistant", said);
      if (this.#speech === speech) this.#speech = null;
      this.#settle();
    }
  }

  #play(pcm: Buffer, speech: AbortController): boolean {
    if (speech.signal.aborted || this.#muted || this.#state === "listening") return false;
    this.#playingUntil = Math.max(this.#playingUntil, Date.now()) + (pcm.length / 2 / VOICE_RATE) * 1000;
    this.#set("speaking");
    this.#time("sound");
    this.#waitingSince = 0;
    this.emit("audio", pcm);
    return true;
  }

  #quiet(): void {
    this.#speech?.abort();
    this.#speech = null;
    this.#playingUntil = 0;
    this.#o.voice.hush();
    this.emit("hush");
    this.#settle();
  }

  // --- Small things ---

  #endTurn(turn: object): void {
    if (this.#turn !== turn) return;
    this.#turn = null;
    this.#settle();
  }

  /** Goes back to idle once the sound has finished playing, then looks for news. */
  #settle(): void {
    if (this.#turn || this.#closed) return;
    const left = this.#playingUntil - Date.now();
    if (left > 0 || this.#speech) {
      this.#set("speaking");
      if (left > 0) setTimeout(() => this.#settle(), left + 10);
      return;
    }
    this.#set("idle");
    this.#nextNews();
  }

  #set(state: State): void {
    this.#state = state;
    this.#show();
  }

  #show(): void {
    this.emit("view", this.view);
  }

  #time(step: "heard" | "understood" | "sound"): void {
    if (this.#waitingSince) this.emit("timing", step, Date.now() - this.#waitingSince);
  }

  #fail(error: unknown): void {
    this.#problem = error instanceof Error ? error.message : "Something went wrong.";
    this.#show();
  }

  #remember(role: "user" | "assistant", content: string): void {
    this.#history = [...this.#history, { role, content }].slice(-8);
  }

  #lastSaid(): string | null {
    return this.#history.findLast((message) => message.role === "assistant")?.content ?? null;
  }

  #focused(): Thread | null {
    return (this.#focus && this.#threads.get(this.#focus)) || null;
  }

  #setFocus(thread: Thread | null): void {
    const project = this.#focused()?.projectId;
    this.#focus = thread?.key ?? null;
    if (thread?.projectId !== project) this.#refreshTerms();
  }

  #recent(): Thread[] {
    const rank = (thread: Thread) => (thread.pending ? 0 : thread.status === "running" ? 1 : 2);
    return [...this.#threads.values()].sort((a, b) => rank(a) - rank(b) || b.updatedAt - a.updatedAt);
  }

  #projects(): { connector: Connector; project: Project }[] {
    return [...this.#connectors.values()].filter(({ up }) => up).flatMap(({ connector }) => connector.projects().map((project) => ({ connector, project })));
  }

  #connector(agent: AgentName): Connector {
    const link = this.#connectors.get(agent);
    if (!link?.up) throw new Error(phrase("notConnected", "english"));
    return link.connector;
  }

  #refreshTerms(): void {
    if (!this.#o.termsFor) return;
    const all = this.#projects();
    const focus = this.#focused() ?? this.#recent()[0];
    const project = all.find(({ project }) => project.id === focus?.projectId)?.project ?? all[0]?.project ?? null;
    const names = ["Rightu", ...[...this.#connectors.values()].map(({ connector }) => connector.label), ...(project ? [project.name] : [])];
    this.#o
      .termsFor(project, this.#recent().slice(0, 20).map((thread) => thread.title), names)
      .then((terms) => {
        this.#terms = terms;
        // Saaras hears names best with a short list. The writing step gets all of them and fixes the rest.
        this.#o.ears.setTerms(terms.slice(0, EAR_TERMS));
      })
      .catch(() => {});
  }
}
