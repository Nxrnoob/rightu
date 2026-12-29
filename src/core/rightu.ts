// Ties everything together: listens while the key is held, acts on what was said,
// and tells the user about their threads without talking over them.
import { harmlessAlways } from "./safe.ts";
import { homedir } from "node:os";
import { basename } from "node:path";
import { HOME, mentions, type Announcement, type Control, type Decision, type Director, type Heard } from "./director.ts";
import { effortName, examples, type Use, providerName, chooseModel, doubles, likelyModels, providerSaid, type Model } from "./models.ts";
import { findFolder } from "./folders.ts";
import { addsMore, asksChoices, asksWhat, bringsBack, cantUndo, saysAllow, saysNo, saysOnce, spokenList, dangles, folderNamed, lets, meansHere, NAME, onlyAnEffort, opensThread, sameAgain, saysLevel, saysAlways, saysNew, saysYes, threadNamed, withoutName, namesBrand, onlyYes, sameThread, listed } from "./words.ts";
import { Emitter } from "./emitter.ts";
import type { Words } from "./hearing.ts";
import { languagesOf } from "./voices.ts";
import { ENGLISH, languageFor, styleOf, type Language, type MorePhrase, type Phrase, type Style } from "./languages.ts";
import { romanize } from "./romanize.ts";
import { SarvamError, type ChatMessage } from "./sarvam/api.ts";
import type { AgentName, Answers, Connector, Origin, Pending, Project, Question, Thread } from "./types.ts";

export type State = "idle" | "listening" | "thinking" | "speaking";

/** The sentence that a piece of sound belongs to, as it is shown. */
export interface Line {
  id: number;
  text: string;
  /** The first sentence of what is being said. */
  first?: boolean;
}

export interface Card {
  thread: { key: string; title: string; app: string; project: string };
  pending: Pending;
  /** For a request with several questions, the one being asked now. */
  question: Question | null;
}

export interface View {
  state: State;
  /** Someone is talking and Rightu is taking it in, with the key or with the open microphone. */
  hearing: boolean;
  muted: boolean;
  /** What the user is saying, or said last. */
  heard: string;
  /** What Rightu is saying, or said last. */
  said: string;
  /** The last instruction passed to an agent. */
  sent: { text: string; to: string } | null;
  card: Card | null;
  threads: { key: string; title: string; app: string; project: string; status: Thread["status"]; focused: boolean; from: Origin; /** What it waits for, what went wrong, or its last reply. */ content: string; at: number }[];
  connections: { agent: AgentName; label: string; up: boolean }[];
  problem: string | null;
}

export interface RightuEvents {
  view: (view: View) => void;
  /** Whole MP3 frames to play now, and the sentence it is part of. */
  audio: (mp3: Uint8Array, line: Line) => void;
  /** All sound of a sentence was sent. */
  lineEnd: (id: number) => void;
  /** Stop playing at once. */
  hush: () => void;
  /** Pause the sound, and carry on with it. */
  hold: (on: boolean) => void;
  /** How long each step took, counted from when the key went up. */
  timing: (step: "heard" | "understood" | "sound", ms: number) => void;
  trace: (entry: Trace) => void;
}

/** One line per thing that happened, for finding out later why Rightu did what it did. */
export type Trace = { what: string } & Record<string, unknown>;

/** The parts of Hearing and Voice that Rightu needs, so tests can stand in for them. */
export interface Listening {
  begin(partial?: (text: string) => void): Promise<Words>;
  audio(pcm: Uint8Array): void;
  end(): void;
  cancel(): void;
  setTerms(terms: string[]): void;
}
export interface Speaking {
  say(text: string, audio: (mp3: Uint8Array, seconds: number) => void, language?: string, speaker?: string): Promise<void>;
  hush(): void;
  speakAs?(speaker: string, language: string): void;
}

export interface RightuOptions {
  ears: Listening;
  voice: Speaking;
  /** The voices the user chose, by language. */
  speakers?: Record<string, string>;
  director: Director;
  connectors: Connector[];
  /** Words to listen for in a project folder. */
  termsFor?: (project: Project | null, titles: string[], names: string[]) => Promise<string[]>;
  defaultAgent?: AgentName;
  language?: Language;
  style?: Style;
  muted?: boolean;
  /** Shorter waits, for tests. */
  pace?: Pace;
}

export interface Pace {
  /** Silence between two pieces of news. */
  gap: number;
  progressHold: number;
  progressEvery: number;
  /** Time to answer a request before other news is told. */
  answer?: number;
  /** The first wait after Sarvam failed to say something. */
  retry?: number;
  /** How long to wait for the rest of a sentence. */
  rest?: number;
  /** How long a voice has to stay chosen before it is heard. */
  sample?: number;
}

interface Asked {
  card: Card;
  /** The user has heard this request, and it was the last thing they heard about. Only then can a "yes" count. */
  heard: boolean;
  /** Its reading out had begun. */
  begun?: boolean;
  /** Only the short question was being asked, because the user knows the request. */
  known?: boolean;
  /** Rightu was asking back before allowing something for good. */
  sure?: boolean;
}

/** Someone is talking near the open microphone, and it isn't known yet whether it is meant for Rightu. */
interface Overheard {
  asked: Asked | null;
  words: Promise<Words>;
  /** What was seen so far. */
  partial: string;
}

interface Turn {
  started: number;
  words: Promise<Words>;
  /** What was being asked at that moment. Later requests never take its place. */
  asked: Asked | null;
  /** The words have arrived, so a new press can no longer lose them. */
  heard: boolean;
  /** The thread whose request this press cut off. */
  cutOff?: string;
}

type News = { key: string; type: Announcement["type"]; /** What the agent wrote, or what the user asked. */ text?: string; at: number; tries?: number; /** The id of a request the user knows of already, because they cut it off. One short question is enough. */ known?: string; /** Asks back before allowing something for good. */ sure?: boolean };
/** What is being read out, and when it began and will end. */
type Reading = { key: string; pendingId: string | null; from: number; until: number; speech: AbortController; /** How much of it there is so far, in ms. */ sound: number; known: boolean; sure: boolean };

const URGENCY: Record<News["type"], number> = { approval: 0, question: 0, answer: 1, failed: 1, finished: 1, progress: 2 };
/** Below this the model is guessing, and a wrong guess could start or stop real work. */
const SURE_ENOUGH = 0.5;
/** More than about this many and Saaras starts missing them again (see test/live/terms.ts). */
const EAR_TERMS = 12;
const UNFINISHED_MS = 60_000;
/** For this long, "not there" is about the last order. */
const CORRECT_MS = 180_000;
/** For this long after Rightu or the user spoke, they are in a conversation and don't need to say its name. */
const TALKING_MS = 30_000;
/**
 * How sure it must be that open-microphone speech is meant for Rightu. Measured with test/live/meant.ts.
 * Between `maybe` and `act`, anything that would change something is checked with the user first.
 */
const MEANT = { inConversation: { maybe: 0.4, act: 0.7 }, outOfNowhere: { maybe: 0.5, act: 0.7 } };
const countWords = (text: string) => text.trim().split(/\s+/).length;
/** The option agents add for "none of these". */
const OTHER = /^\W*(?:other|others|something else|custom|none of (?:these|the above))\b/i;
const SHORTER = /\b(?:keep it short|shorter|in short|one line|just the result|be brief|too long|short me(?:in)?|short में)|छोटा (?:बोलो|करो|बताओ)|कम शब्दों/iu;
const LONGER = /\b(?:in detail|more detail|details|full story|everything about|detail में)|पूरा बताओ/iu;
/** What a "yes" or "no" to a request can come as. */
const ANSWERS = new Set<Decision["kind"]>(["approval", "talk", "follow_up", "new_task"]);
const MODEL_KINDS = new Set<Decision["kind"]>(["new_task", "follow_up", "redirect", "talk", "question", "status"]);
const WORK_KINDS = new Set<Decision["kind"]>(["new_task", "follow_up", "redirect"]);
const HARMLESS = new Set<Decision["kind"]>(["talk", "status", "question", "more", "repeat"]);
const UNSURE_MS = 15_000;
/** With the microphone open, a "yes" only counts this soon after the request was read out. */
const YES_WINDOW_MS = 25_000;
/** A sentence that seems cut off waits this long for its other half. */
const REST_MS = 1800;
/** After this much of a request, "allow it" is about that one. */
const BEGUN_MS = 1200;
const HELD_MS = 3_600_000;
/** Then it is carried out as it is. */
const LONGEST_THOUGHT_MS = 60_000;
/** Only its name. */
const CALL = /^\s*\S+\s*$/;
const JUST_ANSWER = "\n\nJust answer this. Do not change any files.";
/** How much of a request has to be heard before it can be answered. */
const MOSTLY = 0.6;
/** A press shorter than this only silences Rightu. */
const TAP_MS = 250;

const APPS: { agent: AgentName; label: string }[] = [
  { agent: "t3code", label: "T3 Code" },
  { agent: "opencode", label: "OpenCode" },
];
const shortTitle = (title: string) => (title.length > 40 ? title.slice(0, 40).replace(/\s+\S*$/, "") : title).replace(/[\s.,;:]+$/, "");
/** For the screen: a few plain sentences, without the marks agents write with. */
function contentOf({ pending, lastError, lastReply, status }: Thread): string {
  if (pending) return pending.kind === "approval" ? `${pending.title}?` : (pending.questions[0]?.text ?? "");
  const text = (status === "failed" && lastError) || lastReply || "";
  const plain = text.replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/^\s*(?:#+|[-*>])\s+/gm, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();
  return plain.length > 420 ? `${plain.slice(0, 420).replace(/\s+\S*$/, "")}…` : plain;
}
/** Single words that are enough to cut in with. */
const CUT_IN = /^\W*(?:stop|wait|no|yes|yeah|yep|sure|ok|okay|ruko|bas|haan|nahi|chup|रुको|बस|हाँ|नहीं|चुप|ஆமா|ஆமாம்|வேண்டாம்|நிறுத்து|ஓகே|అవును|వద్దు|ಹೌದು|ಬೇಡ|হ্যাঁ|না|हो|नको)(?![\p{L}\p{M}])/iu;

type Unfinished = { kind: "new_task" | "stop" | "question" | "order" | "opened" | "model" | "provider"; text: string; at: number; decision?: Heeded; key?: string; model?: string; /** The same model from several providers, and whether the user was asked to choose. */ rows?: Model[]; asked?: boolean };

interface Half {
  text: string;
  since: number;
  asked: Asked | null;
  timer?: NodeJS.Timeout;
  take: () => Promise<void>;
}

/** A decision, with the words that named the model if those were said in another sentence. */
type Heeded = Decision & { /** Given again to another thread. */ moved?: boolean; modelText?: string; /** Found, but asked for with an effort it does not have. */ modelId?: string; /** Chosen from the providers that were just named. */ chosen?: Model };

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
  #pace: Required<Pace>;
  /** What is being read out now, until it is clear whether the user really heard it. */
  #reading: Reading | null = null;
  /** The thread the user last heard news about. */
  #lastHeard: string | null = null;
  /** After a question, nothing else is said for a while, so an answer can only be about that question. */
  #answerBy = 0;
  #done = new Map<string, { reply: string | null; at: number }>();
  /** Requests the user has heard, newest last. */
  #told: string[] = [];
  /** Requests the user cut off after the first moment, newest last. */
  #cutOff: string[] = [];
  #answers = new Map<string, Answers>();
  #lastProgress = 0;

  #speech: AbortController | null = null;
  /** The last thing said was only to let the user hear a voice. */
  #sampling = false;
  #sampleTimer: NodeJS.Timeout | undefined;
  #playingUntil = 0;
  #turn: Turn | null = null;
  #terms: string[] = [];
  /** Goes up on every "stop", so work that was still being written down is dropped. */
  #stops: { key: string | null }[] = [];
  #writing = 0;
  /** A request that Rightu answered with "which project?" or "which thread?". */
  #unfinished: Unfinished | null = null;
  /** The last thing a thread was told, in case that was the wrong thread. */
  #lastOrder: { text: string; key: string; decision: Heeded; wasBusy: boolean; at: number; /** Only a setting was changed. This puts it back. */ restore?: () => Promise<void> } | null = null;
  /** What the user last wanted from each thread. The next time it finishes, that is what they want to hear. */
  #wanted = new Map<string, { text: string; question: boolean; runsBefore: number }>();
  /** What the user already heard about each thread. */
  #toldAbout = new Map<string, string>();
  #over: Overheard | null = null;
  /** Said so far by somebody who has not finished. Without a timer they are talking again already. */
  #half: Half | null = null;
  /** A request that may not have been meant for Rightu, until the user says so. */
  #unsure: { text: string; shown: string; asked: Asked | null; decision: Decision; stops: number; at: number } | null = null;
  /** What Rightu said lately. */
  #lines: string[] = [];
  /** "Always allow" was asked back about this request. */
  #confirming: { pendingId: string; at: number } | null = null;
  /** Threads the user put away by voice, so they can be brought back. */
  #archived: Thread[] = [];
  /** Threads that were put in plan mode by voice. */
  #planning = new Set<string>();
  #lastTalk = 0;
  #heardAt = 0;
  #learned = new Set<string>();
  #language: Language;
  #closed = false;
  /** When the key went up, until the first sound comes back. */
  #waitingSince = 0;
  /** Since when the voice has been paused, because someone else was talking. */
  #heldSince = 0;
  #lineId = 0;

  constructor(options: RightuOptions) {
    super();
    this.#o = options;
    this.#muted = options.muted ?? false;
    this.#style = options.style ?? "english"; // until the user has said something
    this.#language = options.language ?? languageFor("hi-IN");
    this.#pace = { gap: 500, progressHold: 4000, progressEvery: 30_000, answer: 12_000, retry: 2000, rest: REST_MS, sample: 250, ...options.pace };
    for (const connector of options.connectors) this.#attach(connector);
  }

  get view(): View {
    const app = (thread: Thread) => this.#connectors.get(thread.agent)?.connector.label ?? thread.agent;
    return {
      state: this.#state,
      hearing: this.#state === "listening" || this.#over !== null,
      muted: this.#muted,
      heard: this.#heard,
      said: romanize(this.#said),
      sent: this.#sent,
      card: this.#card(),
      threads: this.#recent().map((thread) => ({
        key: thread.key,
        title: thread.title,
        app: app(thread),
        project: thread.projectName,
        status: thread.status,
        focused: thread.key === this.#focus,
        from: thread.origin ?? (thread.agent === "opencode" ? "opencode" : "t3"),
        content: contentOf(thread),
        at: thread.updatedAt,
      })),
      connections: [...this.#connectors.values()].map(({ connector, up }) => ({ agent: connector.agent, label: connector.label, up })),
      problem: this.#problem,
    };
  }

  /** The key went down. */
  press(): void {
    // While an earlier request is still being carried out, a new one can start.
    if (this.#closed || (this.#turn && !this.#turn.heard)) return;
    if (this.#over) this.#o.ears.cancel();
    this.#over = null;
    const reading = this.#reading;
    this.#countHeard();
    const asked = this.#asked(false, reading);
    const words = this.#o.ears.begin((text) => {
      this.#heard = text;
      this.#show();
    });
    words.catch(() => {});
    // Set before going quiet, so that no waiting news can start in between.
    this.#turn = { started: Date.now(), words, asked, heard: false, ...(reading?.pendingId && { cutOff: reading.key }) };
    this.#quiet();
    this.#heard = "";
    this.#problem = null;
    this.#set("listening");
  }

  audio(pcm: Uint8Array): void {
    if (this.#state === "listening" || this.#over) this.#o.ears.audio(pcm);
  }

  // --- The open microphone ---

  /** The microphone was turned off. What was being said is dropped. */
  deaf(): void {
    if (this.#over) this.#o.ears.cancel();
    this.#over = null;
    if (this.#half) clearTimeout(this.#half.timer);
    this.#half = null;
    this.#unsure = null;
    this.#carryOn();
    this.#settle();
  }

  /** Someone started talking. It may not be meant for Rightu, so nothing changes yet. */
  speechStart(): void {
    if (this.#closed || this.#over || (this.#turn && !this.#turn.heard)) return;
    if (this.#half) clearTimeout(this.#half.timer);
    const over: Overheard = { asked: this.#half?.asked ?? this.#asked(true), words: this.#o.ears.begin((text) => this.#overheard(over, text)), partial: "" };
    over.words.catch(() => {});
    this.#over = over;
    this.#show();
  }

  async speechEnd(): Promise<void> {
    const over = this.#over;
    if (!over) return;
    const since = Date.now();
    this.#o.ears.end();
    try {
      const words = await over.words;
      if (this.#over !== over) return;
      this.#over = null;
      this.#waitingSince = since;
      await this.#heardAloud(words, over);
      if (!this.#half) this.#carryOn();
    } catch (error) {
      if (this.#over === over) this.#over = null;
      const half = this.#half;
      this.#half = null;
      if (half) await half.take();
      this.#carryOn();
      this.#trace({ what: "hearing failed", error: String(error) });
      // Without a key or the internet it would seem to ignore the user.
      if (error instanceof SarvamError) this.#fail(error);
    } finally {
      this.#settle();
    }
  }

  /** Cuts Rightu off when the user talks over it, but not when it hears its own voice. */
  #overheard(over: Overheard, partial: string): void {
    over.partial = partial;
    if (this.#over !== over) return;
    if (this.#speaking() && !this.#isEcho(partial, 2) && (CUT_IN.test(partial) || partial.trim().split(/\s+/).length >= 2)) {
      this.#hold();
    }
    if (this.#inConversation()) {
      this.#heard = partial;
      this.#show();
    }
  }

  async #heardAloud(words: Words, over: Overheard): Promise<void> {
    const half = this.#half;
    this.#half = null;
    if (!words.text && !half) return;
    if (half && !words.text) return half.take();
    if (words.text && this.#isEcho(words.text)) return this.#trace({ what: "ignored", why: "own voice", text: words.text });
    const text = half ? `${half.text} ${words.text}`.trim() : words.text;
    const asked = half ? half.asked : over.asked;
    if (words.language) this.#follow(words.language);
    const stops = this.#stops.length;
    const inConversation = this.#inConversation();
    const unsure = this.#unsure && Date.now() - this.#unsure.at < UNSURE_MS ? this.#unsure : null;
    const decision = await this.#understand(text, asked, {
      sinceSpoken: this.#lastTalk ? Math.round((Date.now() - this.#lastTalk) / 1000) : null,
      ...(unsure && { unsure: unsure.text }),
    });
    if (unsure && decision.forRightu === "yes" && saysYes(text)) {
      this.#unsure = null;
      return this.#take(unsure.text, unsure.shown, unsure.asked, unsure.decision, unsure.stops);
    }
    if (unsure && decision.forRightu === "no" && countWords(text) <= 5) {
      this.#unsure = null;
      return this.#trace({ what: "ignored", why: "the user said it was not for Rightu", text: unsure.text });
    }

    // In a conversation, naming a thread or an effort is not something one says to a friend.
    if (inConversation && !decision.control && decision.kind !== "stop" && ((decision.thread && threadNamed(text)) || onlyAnEffort(text))) decision.addressed = Math.max(decision.addressed, 0.75);
    const { maybe, act } = MEANT[inConversation ? "inConversation" : "outOfNowhere"];
    const named = NAME.test(text);
    if (!named && decision.addressed < maybe) return this.#trace({ what: "ignored", why: "not for Rightu", text, addressed: decision.addressed, inConversation });
    const shown = half ? romanize(text) : words.shown;
    const carryOut = async () => {
      // "Yeah, sure" to somebody else in the room must not allow anything.
      const answers = asked?.card.pending.kind === "approval" && (decision.allow !== "unclear" || saysYes(text) || saysAllow(text));
      if (!named && decision.addressed < act && (answers || !HARMLESS.has(decision.kind))) {
        this.#unsure = { text, shown, asked, decision, stops, at: Date.now() };
        this.#trace({ what: "asked if it was meant", text, addressed: decision.addressed });
        this.#heard = shown;
        this.#style = styleOf(text);
        return this.#speak("forMe");
      }
      this.#unsure = null;
      decision.openMic = { mayAsk: named || decision.addressed >= act };
      await this.#take(text, shown, asked, decision, stops);
    };
    // People stop to think. Half an order must not be carried out, and a stop must never wait.
    const talkingAgain = this.#over !== null;
    const since = half?.since ?? Date.now();
    const unfinished = decision.complete < 0.5 || dangles(text) || (!decision.task && !decision.model && !decision.control && WORK_KINDS.has(decision.kind) && !CALL.test(text));
    const answered = decision.kind === "stop" || (asked !== null && decision.allow !== "unclear" && !talkingAgain);
    if (!answered && (talkingAgain || unfinished) && Date.now() - since < LONGEST_THOUGHT_MS) {
      this.#trace({ what: "waiting for the rest", text, complete: decision.complete });
      const waiting: Half = { text, since, asked, take: carryOut };
      if (!talkingAgain) {
        waiting.timer = setTimeout(() => {
          if (this.#half !== waiting) return;
          this.#half = null;
          void carryOut().finally(() => (this.#carryOn(), this.#settle()));
        }, this.#pace.rest);
      }
      this.#half = waiting;
      return;
    }
    await carryOut();
  }

  /** From here on it is a request like any other. */
  async #take(text: string, shown: string, asked: Asked | null, decision: Decision, stops: number): Promise<void> {
    const turn: Turn = { started: Date.now(), words: Promise.resolve({ text, shown }), asked, heard: true };
    this.#turn = turn;
    this.#quiet();
    this.#problem = null;
    this.#set("thinking");
    try {
      await this.#carryOut(text, shown, asked, decision, stops);
    } finally {
      this.#endTurn(turn);
    }
  }

  /** Pauses while someone talks. If it turns out not to be for Rightu, it carries on where it was. */
  #hold(): void {
    if (this.#heldSince) return;
    this.#heldSince = Date.now();
    // Stays "speaking" until it carries on or goes quiet, also when no sound has come yet.
    this.#playingUntil = Math.max(this.#playingUntil, this.#heldSince) + HELD_MS;
    this.emit("hold", true);
  }

  #carryOn(): void {
    if (!this.#heldSince) return;
    const held = Date.now() - this.#heldSince;
    this.#heldSince = 0;
    this.#playingUntil += held - HELD_MS;
    if (this.#reading) {
      this.#reading.from += held;
      if (this.#reading.until) this.#reading.until += held;
    }
    this.#trace({ what: "paused", ms: held });
    this.emit("hold", false);
  }

  #speaking(): boolean {
    return this.#speech !== null || this.#playingUntil > Date.now();
  }

  #inConversation(): boolean {
    return this.#speaking() || [...this.#wanted.values()].some((wanted) => wanted.question) || Date.now() - this.#lastTalk < TALKING_MS;
  }

  /** The microphone can pick up Rightu's own words from the speakers. */
  #isEcho(text: string, least = 3): boolean {
    const plain = (words: string) => romanize(words).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    const pairs = (words: string[]) => words.slice(1).map((word, i) => `${words[i]} ${word}`);
    // A recording of Rightu, such as a demo that is being played, has its own sentences in it.
    const all = pairs(plain(text));
    if (all.length >= 7) {
      const said = new Set(this.#lines.flatMap((line) => pairs(plain(line))));
      if (all.filter((pair) => said.has(pair)).length / all.length > 0.5) return true;
    }
    if (!this.#said || (!this.#speaking() && Date.now() - this.#playingUntil > 2500)) return false;
    // Nobody answers "Should I allow it?" with the end of that question.
    const own = plain(this.#said).join(" ");
    const last = plain(this.#said.trim().split(/(?<=[.?!।])\s+/).at(-1)!).join(" ");
    const said = plain(text);
    if (this.#card()?.pending.kind === "approval" && ((said.length >= 3 && own.endsWith(said.join(" "))) || (said.length >= 2 && said.join(" ") === last))) return true;
    // After "Which model? It has Opus and Sonnet", the answer is one of its own words.
    if (!this.#speaking() && this.#said.includes("?") && countWords(text) <= 6) return false;
    const mine = new Set(plain(this.#said));
    const heard = plain(text);
    return heard.length >= least && heard.filter((word) => mine.has(word)).length / heard.length > 0.7;
  }

  /** Changes the voice, and lets the user hear it. */
  useVoice(speaker: string): void {
    const codes = languagesOf(speaker);
    if (!codes.length) return;
    this.#o.speakers = { ...this.#o.speakers, ...Object.fromEntries(codes.map((code) => [code, speaker])) };
    this.#o.voice.speakAs?.(this.#speaker(), this.#language.code);
    // The next voice doesn't wait for the one before it to finish.
    if (this.#sampling && this.#speaking()) this.#quiet();
    // Going through them quickly, only the one that is stopped at is asked for.
    clearTimeout(this.#sampleTimer);
    this.#sampleTimer = setTimeout(() => this.#sample(speaker, codes[0]!), this.#pace.sample);
  }

  /** Lets a voice be heard in the language it was made for, also when Rightu is speaking another one now. */
  #sample(speaker: string, code: string): void {
    if (this.#closed || this.#state !== "idle" || this.#speaking()) return;
    const own = languageFor(code);
    const english = speaker.includes("_en_") || (speaker.includes("_enhi_") && this.#style === "english");
    const speech = this.#beginSpeech();
    this.#sampling = true;
    this.#speakAll([(english ? ENGLISH : own.lines).newVoice ?? ENGLISH.newVoice], speech, undefined, { language: english ? "en-IN" : own.code, speaker }).catch((error) => this.#fail(error));
  }

  #speaker(): string {
    return this.#o.speakers?.[this.#language.code] ?? this.#language.voice;
  }

  #follow(language: Language): void {
    if (language.code === this.#language.code) return;
    this.#trace({ what: "language", to: language.name });
    this.#language = language;
    this.#o.director.speakIn(language);
    this.#o.voice.speakAs?.(this.#speaker(), language.code);
  }

  // --- The talk key ---

  /** The key went up. Resolves when what was said has been dealt with. */
  async release(): Promise<void> {
    const turn = this.#turn;
    if (!turn || this.#state !== "listening") return;
    if (Date.now() - turn.started < TAP_MS) return this.cancel();
    this.#set("thinking");
    this.#waitingSince = Date.now();
    this.#o.ears.end();
    try {
      const words = await turn.words;
      turn.heard = true;
      this.#time("heard");
      if (this.#turn !== turn) return;
      if (!words.text) {
        this.#problem = "I didn't hear anything.";
        return;
      }
      if (words.language) this.#follow(words.language);
      await this.#hear(words.text, words.shown, turn.asked);
    } catch (error) {
      this.#fail(error);
    } finally {
      this.#endTurn(turn);
    }
  }

  cancel(): void {
    if (!this.#turn || this.#turn.heard) return this.#quiet();
    this.#o.ears.cancel();
    // A tap means quiet. A request that was cut off with it stays on the screen.
    const { cutOff } = this.#turn;
    this.#news = this.#news.filter((news) => !(news.known && news.key === cutOff));
    this.#endTurn(this.#turn);
  }

  /**
   * The same as speaking, but typed. Any program on this computer can do this, including a
   * coding agent, so it can never answer a permission request.
   */
  async say(text: string): Promise<void> {
    if (this.#turn) this.cancel();
    this.#countHeard();
    const asked = this.#asked();
    const turn: Turn = { started: Date.now(), words: Promise.resolve({ text, shown: text }), asked: asked?.card.pending.kind === "approval" ? null : asked, heard: true };
    this.#turn = turn;
    this.#quiet();
    this.#problem = null;
    this.#set("thinking");
    try {
      await this.#hear(text, text, turn.asked);
    } catch (error) {
      this.#fail(error);
    } finally {
      this.#endTurn(turn);
    }
  }

  close(): void {
    this.#closed = true;
    clearTimeout(this.#newsTimer);
    clearTimeout(this.#sampleTimer);
    if (this.#half) clearTimeout(this.#half.timer);
    this.#news = [];
    this.#over = null;
    this.#turn = null;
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
  async approve(key: string, pendingId: string, allow: boolean, always = false): Promise<void> {
    // They have seen it, so it is not read out any more.
    if (this.#threads.get(key)?.pending?.id === pendingId) {
      if (this.#reading?.key === key) this.#reading = null;
      this.#news = this.#news.filter((news) => news.key !== key || news.type !== "approval");
    }
    this.#quiet();
    await this.#decide(key, pendingId, allow, always ? "always" : null, true).catch((error) => {
      if (this.#threads.get(key)?.pending?.id === pendingId) this.#news.push({ key, type: "approval", at: Date.now(), known: pendingId });
      this.#fail(error);
    });
  }

  /** The models of each connected app, for looking up why one is not found. */
  async models(): Promise<string> {
    const links = [...this.#connectors.values()].filter(({ connector, up }) => up && connector.models);
    const lists = await Promise.all(links.map(async ({ connector }) => {
      const { list } = await connector.models!(null, connector.projects()[0]?.id ?? "").catch(() => ({ list: [] }));
      return [`${connector.label}: ${list.length} models`, ...list.map((model) => `  ${model.name}   ${model.id}   ${model.efforts.join(" ")}`)].join("\n");
    }));
    return lists.join("\n");
  }

  /** Options picked by clicking. */
  async pick(key: string, pendingId: string, labels: string[]): Promise<void> {
    this.#quiet();
    const card = this.#cardFor(this.#threads.get(key));
    if (card?.pending.id === pendingId && card.question) await this.#answer(card, labels).catch((error) => this.#fail(error));
  }

  // --- What the user said ---

  async #hear(text: string, shown: string, asked: Asked | null): Promise<void> {
    const stops = this.#stops.length;
    this.#heard = shown;
    this.#show();
    await this.#carryOut(text, shown, asked, await this.#understand(text, asked), stops);
  }

  async #understand(said: string, asked: Asked | null, openMic?: Heard["openMic"], looked = false): Promise<Decision> {
    // Its name matters only for who the words are meant for.
    const text = openMic ? said : withoutName(said);
    const card = asked?.card;
    const askedThread = card && this.#threads.get(card.thread.key);
    const lastThread = this.#lastOrder && Date.now() - this.#lastOrder.at < CORRECT_MS ? this.#threads.get(this.#lastOrder.key) : null;
    const decision = await this.#o.director.understand({
      text,
      focus: this.#focused(),
      asked: card && askedThread ? { thread: askedThread, pending: card.pending, ...(card.question && { question: card.question }) } : null,
      // People say "the home folder", and not the name it has on the disk.
      threads: this.#recent().map((thread) => this.#asSaid(thread)),
      projects: [{ id: homedir(), name: HOME, path: homedir() }, ...this.#projects().map(({ project }) => project).filter((project, i, all) => project.path !== homedir() && all.findIndex((other) => other.path === project.path) === i)],
      agents: APPS,
      lastSpoken: (this.#sampling ? this.#lastSaid() : this.#said) || null,
      ...(lastThread && { lastOrder: { text: this.#lastOrder!.text, thread: lastThread } }),
      ...(openMic && { openMic }),
    });
    const real = (thread: Thread) => this.#threads.get(thread.key) ?? thread;
    if (decision.thread) decision.thread = real(decision.thread);
    if (decision.moveTo?.thread) decision.moveTo.thread = real(decision.moveTo.thread);
    decision.maybe = decision.maybe.map(real);
    // "Ask it to…" is about the thread they are in. A model sometimes picks another one from the list.
    const here = this.#focused();
    if (here && decision.thread && decision.thread.key !== here.key && !decision.specific && !mentions(text, this.#asSaid(decision.thread), WORK_KINDS.has(decision.kind))) decision.thread = null;
    const twin = (one: Thread, other: Thread) => one.agent === other.agent && one.title === other.title;
    if (here && sameThread(text) && (!decision.thread || twin(decision.thread, here))) (decision.thread = here), (decision.specific = false);
    // Asking which of two threads with the same name is meant can't be answered. It is the current one, or else the latest.
    const [first, second] = decision.maybe;
    if (!decision.thread && decision.specific && first && second && twin(first, second) && mentions(text, { ...first, projectName: "", lastReply: null })) {
      decision.thread = here && twin(here, first) ? here : first.updatedAt >= second.updatedAt ? first : second;
    } else if (here && decision.thread && !decision.project && twin(decision.thread, here)) decision.thread = here;
    // "In OpenCode, tell the login thread…" is not about a login thread in another app.
    if (decision.thread && decision.agent && decision.thread.agent !== decision.agent) {
      decision.thread = null;
      decision.specific = true;
    }
    // An older thread that the app did not list may still be there.
    if (!looked && decision.specific && !decision.thread && (await this.#lookForOlder(text, decision.agent))) return this.#understand(said, asked, openMic, true);
    // "Move the logo to the assets folder" is work in this project.
    const name = decision.kind === "new_task" && (saysNew(text) || !decision.task) ? folderNamed(text) : null;
    if (name && !/^home$/i.test(name) && (!decision.project || decision.project.path === homedir())) {
      const folder = this.#projects().find(({ project }) => project.name.toLowerCase() === name.toLowerCase())?.project ?? (await findFolder(name));
      if (folder) decision.project = folder;
      else (decision.noFolder = true), (decision.project = null);
    }
    this.#trace({ what: "understood", text, ...decision, thread: decision.thread?.title ?? null, moveTo: decision.moveTo && (decision.moveTo.thread?.title ?? "unclear"), project: decision.project?.name ?? null, maybe: decision.maybe.map((thread) => thread.title), focus: this.#focused()?.title ?? null, asked: card?.pending.kind ?? null });
    return decision;
  }

  /** The thread with its project named the way people say it. */
  #asSaid(thread: Thread): Thread {
    return this.#isHome(thread) ? { ...thread, projectName: HOME } : thread;
  }

  #isHome(thread: Thread): boolean {
    return this.#connectors.get(thread.agent)?.connector.projects().find((project) => project.id === thread.projectId)?.path === homedir();
  }

  /** Asks the apps for threads they did not list. True if there are new ones. */
  async #lookForOlder(text: string, agent: AgentName | null): Promise<boolean> {
    const name = threadNamed(text);
    if (!name) return false;
    const before = this.#threads.size;
    const links = [...this.#connectors.values()].filter(({ connector, up }) => up && connector.find && (!agent || connector.agent === agent));
    await Promise.all(links.map(({ connector }) => connector.find!(name).catch(() => {})));
    return this.#threads.size > before;
  }

  async #carryOut(said: string, shown: string, asked: Asked | null, decision: Decision, stops: number): Promise<void> {
    const text = withoutName(said);
    this.#time("understood");
    this.#heard = shown;
    this.#style = styleOf(text);
    this.#lastTalk = Date.now();
    if (SHORTER.test(text)) this.#o.director.brief = true;
    else if (LONGER.test(text) || decision.kind === "more") this.#o.director.brief = false;
    this.#show();
    const history = [...this.#history];
    this.#remember("user", text);
    try {
      // Only its name is a call, never something to pass on.
      if (!text.replace(NAME, "").match(/[\p{L}\p{N}]/u)) await this.#speak("listening");
      else if (decision.moveTo && this.#lastOrder) await this.#move(decision, asked, history);
      else if (decision.orders && !decision.all && (WORK_KINDS.has(decision.kind) || decision.kind === "stop")) await this.#actOnEach(text, asked, history, stops, decision);
      else await this.#act(text, decision, asked, history, stops);
    } catch (error) {
      this.#fail(error);
      // They may already have heard "okay", so a failure has to be heard too.
      if (!(error instanceof SarvamError)) await this.#speak("failed");
    }
  }

  /** "Not there, do it in the prompts thread": takes the last order back and gives it to the right thread. */
  async #move(decision: Decision, asked: Asked | null, history: ChatMessage[]): Promise<void> {
    const last = this.#lastOrder!;
    this.#lastOrder = null;
    const wrong = this.#threads.get(last.key);
    let tooLate = false;
    if (last.restore) await last.restore().catch(() => {});
    // Work that was already going on there before the order stays, but the order that waited for it does not.
    if (wrong && last.wasBusy && !last.restore) {
      const took = last.decision.now ? false : await this.#connector(wrong.agent).forgetLast?.(wrong.id).catch(() => false);
      this.#trace({ what: took ? "took the order back" : "could not take the order back", thread: wrong.title });
      this.#wanted.delete(wrong.key);
      tooLate = !took;
    }
    if (wrong && !last.wasBusy && !last.restore) {
      this.#stops.push({ key: wrong.key });
      this.#dropNews(wrong.key);
      this.#wanted.delete(wrong.key);
      await this.#connector(wrong.agent).stop(wrong.id).catch((error) => this.#trace({ what: "could not stop", thread: wrong.title, error: String(error) }));
    }
    const thread = decision.moveTo?.thread ?? null;
    this.#trace({ what: "moved", from: wrong?.title ?? null, to: thread?.title ?? null, text: last.text });
    const order: Heeded = { ...last.decision, kind: last.decision.kind === "new_task" ? "follow_up" : last.decision.kind, moved: true, thread, moveTo: null, agent: null, project: null, orders: false, specific: true };
    if (thread) {
      await this.#act(last.text, order, asked, history, this.#stops.length);
      if (!tooLate || !wrong) return;
      while (this.#speech) await new Promise((resolve) => setTimeout(resolve, 20));
      return this.#speakText(this.#fill("alreadyStarted", { thread: shortTitle(wrong.title) }));
    }
    this.#unfinished = { kind: "order", text: last.text, at: Date.now(), decision: order };
    return this.#askWhich(this.#choices(decision).filter((choice) => choice.key !== last.key));
  }

  /** Two orders in one sentence go to two places, and the user hears where each one went. */
  async #actOnEach(text: string, asked: Asked | null, history: ChatMessage[], stops: number, whole: Decision): Promise<void> {
    const parts = await this.#o.director.split(text);
    if (parts.length < 2) return this.#act(text, whole, asked, history, stops);
    this.#trace({ what: "split", parts });
    /** Asked about an earlier order, such as "which thread?". The others come first, and then it is asked again. */
    let open: { unfinished: Unfinished; question: string } | null = null;
    for (const part of parts) {
      if (this.#stoppedSince(stops, null)) return;
      const decision = await this.#understand(part, asked);
      if (whole.openMic) decision.openMic = whole.openMic;
      await this.#act(part, decision, asked, history, stops);
      if (this.#unfinished && this.#unfinished.kind !== "opened" && part !== parts.at(-1)) open ??= { unfinished: this.#unfinished, question: this.#said };
      while (this.#speech) await new Promise((resolve) => setTimeout(resolve, 20));
      const left = this.#playingUntil - Date.now();
      if (left > 0 && left < 60_000) await new Promise((resolve) => setTimeout(resolve, left + 120));
    }
    if (!open || this.#unfinished || this.#stoppedSince(stops, null)) return;
    this.#unfinished = { ...open.unfinished, at: Date.now() };
    await this.#speakText(open.question);
  }

  async #act(text: string, decision: Heeded, asked: Asked | null, history: ChatMessage[], stops: number): Promise<void> {
    const focus = this.#focused();
    if (decision.kind === "talk" && decision.addressed < 0.3) return;
    // "In the shop app" finishes the request from a moment ago.
    const earlier = this.#unfinished;
    this.#unfinished = null;
    if (earlier && Date.now() - earlier.at < UNFINISHED_MS) {
      const asksWhich = earlier.kind === "order" || earlier.kind === "stop" || earlier.kind === "question";
      if (asksWhich && focus && meansHere(text) && !decision.specific) decision = { ...decision, thread: focus };
      if (earlier.kind === "new_task" && decision.project && text.length < 60) return this.#start(earlier.text, { ...(earlier.decision ?? decision), project: decision.project, agent: decision.agent ?? earlier.decision?.agent ?? null }, history, stops);
      if (earlier.kind === "stop" && (decision.thread || decision.all) && text.length < 60) return this.#stop(decision, focus, earlier.text);
      if (earlier.kind === "question" && (decision.thread || decision.project) && text.length < 60) return this.#lookUp(earlier.text, decision, asked, history);
    }
    if (earlier && Date.now() - earlier.at < UNFINISHED_MS) {
      // The thread that was just opened gets what comes next, unless that is for somewhere else.
      const opened = earlier.kind === "opened" && earlier.key ? this.#threads.get(earlier.key) : null;
      const elsewhere = opened && (decision.specific || decision.several || decision.noFolder ||  (decision.agent && decision.agent !== opened.agent) || (decision.project && !this.#inProject(opened, decision.project)));
      if (opened && decision.task && !elsewhere && !saysNew(text) && ["new_task", "follow_up", "redirect", "question"].includes(decision.kind)) {
        return this.#act(text, { ...decision, kind: "follow_up", thread: opened }, asked, history, stops);
      }
      // Thinking aloud or asking how things are going doesn't use up the opened thread.
      if (opened && (["talk", "status", "more", "repeat"].includes(decision.kind) || (!elsewhere && !decision.task))) this.#unfinished = { ...earlier, at: Date.now() };
      if (earlier.kind === "provider" && earlier.decision && earlier.rows && countWords(text) <= 10 && !["stop", "approval"].includes(decision.kind)) {
        const from = providerSaid(text, earlier.rows);
        const chosen = earlier.rows.find((row) => row.provider === from);
        if (chosen) return this.#act(earlier.text, { ...earlier.decision, chosen }, asked, history, stops);
        if (earlier.asked && countWords(text) <= 4 && !decision.thread && WORK_KINDS.has(decision.kind)) {
          this.#unfinished = { ...earlier, at: Date.now() };
          return this.#speakText(this.#lastSaid() ?? this.#line("notSure"));
        }
      }
      if (earlier.kind === "model" && earlier.decision && lets(text) && !decision.model && text.length < 60) {
        return this.#act(earlier.text, { ...earlier.decision, model: false }, asked, history, stops);
      }
      // "It is there, can you check?" is about the model, and not work for a thread.
      if (earlier.kind === "model" && earlier.decision && !decision.model && !decision.specific && !saysLevel(text) && countWords(text) <= 9 && !["stop", "approval", "answer", "talk"].includes(decision.kind)) {
        return this.#act(earlier.text, { ...earlier.decision, modelText: earlier.decision.modelText ?? earlier.text }, asked, history, stops);
      }
      if (earlier.kind === "model" && earlier.decision && ((decision.model && !decision.task) || saysLevel(text))) {
        return this.#act(earlier.text, { ...earlier.decision, modelText: text, ...(earlier.model && { modelId: earlier.model }) }, asked, history, stops);
      }
    }
    if (earlier?.kind === "order" && earlier.decision && Date.now() - earlier.at < UNFINISHED_MS && text.length < 60) {
      if (decision.thread) return this.#act(earlier.text, { ...earlier.decision, thread: decision.thread, moved: true }, asked, history, stops);
      // Still no thread. Passing on "the other one" as work would lose the order.
      if (decision.specific || (countWords(text) <= 4 && !["stop", "talk", "status"].includes(decision.kind))) {
        this.#unfinished = { ...earlier, at: Date.now() };
        return this.#askWhich(this.#choices(decision));
      }
    }
    // "Do the same in the payments thread": that agent can't know what the same is, so it gets the order itself.
    const last = this.#lastOrder;
    if (last && Date.now() - last.at < CORRECT_MS && decision.thread && decision.thread.key !== last.key && !decision.moved && sameAgain(text)) {
      return this.#act(last.text, { ...last.decision, thread: decision.thread, agent: null, project: null, moved: true, kind: last.restore ? last.decision.kind : "follow_up" }, asked, history, stops);
    }
    // Never quietly use another app than the one that was named.
    if (decision.agent && !this.#connectors.get(decision.agent)?.up && decision.kind !== "talk") return this.#speak("appMissing");

    if (asked?.card.pending.kind === "approval" && decision.allow === "unclear" && asksChoices(text)) {
      const always = asked.card.pending.always;
      return this.#speakText(this.#fill(!always ? "choices" : always.scope === "thread" ? "choicesThread" : "choicesAlways", { covers: spokenList(always?.covers ?? []) }));
    }
    // "Allow the payments one" is about that thread, not the one on screen.
    let card = asked?.card ?? null;
    let heard = asked?.heard ?? false;
    // "Fix only that one and leave the port alone" is not a yes or a no, even while a request is waiting.
    // A plain "yeah" or "allow it" while one request waits is about that request, whatever was said in between.
    const waiting = card?.pending.kind === "approval" ? card : null;
    const risky = waiting?.pending.kind === "approval" && cantUndo(waiting.pending.detail);
    const alone = waiting !== null && [...this.#threads.values()].filter((thread) => thread.pending?.kind === "approval").length === 1;
    // It was being read out when the user cut in. It is on the screen too, so they know what it is about.
    const begun = waiting !== null && !heard && Boolean(asked?.begun);
    const elsewhere = Boolean(decision.thread && decision.thread.key !== waiting?.thread.key) || decision.specific;
    const asksBack = asksWhat(text) || (decision.kind === "question" && /\?\s*$/.test(text));
    // "Allow the paymince one", with several waiting. Guessing could allow the wrong one.
    if (waiting && !alone && decision.specific && !decision.thread && decision.allow !== "unclear" && ANSWERS.has(decision.kind)) {
      this.#lastHeard = null; // A "yes" to "Do you mean this one or that one?" is not a yes to either.
      return this.#askWhich([...this.#threads.values()].filter((thread) => thread.pending?.kind === "approval"));
    }
    if (waiting && (alone || (begun && !elsewhere)) && !asksBack && !["repeat", "more", "status"].includes(decision.kind) && onlyYes(text) && !saysNo(text) && !threadNamed(text) && !decision.model && decision.kind !== "stop") {
      decision = { ...decision, kind: "approval", allow: "yes", thread: null, sure: 1 };
      // Heard once before: a clear "allow it" is enough, unless it can't be undone.
      const known = !heard && !begun && this.#told.includes(waiting.pending.id);
      if (known && saysAllow(text) && !risky) heard = true;
      else if (known) return this.#askShort(waiting);
    }
    if (begun && decision.allow !== "unclear" && ANSWERS.has(decision.kind) && (!decision.thread || decision.thread.key === waiting.thread.key)) {
      if (decision.allow === "yes" && risky && !asked?.known) return asked?.sure ? this.#askSure(waiting) : this.#askShort(waiting);
      heard = true;
    }
    const other = decision.kind === "approval" && decision.thread && decision.thread.key !== card?.thread.key ? this.#cardFor(this.#threads.get(decision.thread.key)) : null;
    // A yes for a request that was not read out yet: read it out first.
    if (other?.pending.kind === "approval") return this.#ask(other);
    if (decision.kind === "approval" && decision.allow === "unclear" && (countWords(text) > 5 || (decision.thread && decision.thread.key !== card?.thread.key))) decision = { ...decision, kind: decision.otherwise };
    if (decision.sure < SURE_ENOUGH && !decision.control && !decision.moved && !(card && decision.allow !== "unclear")) {
      // Asking somebody to repeat what they said to a friend would be odd.
      return decision.openMic && !decision.openMic.mayAsk ? this.#trace({ what: "ignored", why: "unclear, and maybe not for Rightu", text }) : this.#speak("notSure");
    }
    const answering = decision.kind === "approval" || decision.kind === "answer" || (card?.pending.kind === "approval" && decision.allow !== "unclear");
    if (card && decision.thread && decision.thread.key !== card.thread.key && answering) {
      card = this.#cardFor(this.#threads.get(decision.thread.key));
      heard = false;
      if (!card && (decision.kind === "approval" || decision.kind === "answer")) return this.#speak("changed");
    }

    // "Yes, and also run the linter" both answers and adds to the task.
    if (card?.pending.kind === "approval" && decision.allow !== "unclear" && ANSWERS.has(decision.kind)) {
      if (!heard && asked?.sure && card === asked.card) {
        if (decision.allow === "yes") return this.#askSure(card);
        heard = true;
      }
      if (!heard) return this.#knows(card) ? this.#askShort(card) : this.#ask(card);
      const confirming = this.#confirming?.pendingId === card.pending.id && Date.now() - this.#confirming.at < UNFINISHED_MS;
      if (confirming && decision.allow === "no") {
        this.#confirming = null;
        return this.#speakText(this.#fill("notAlways", {}));
      }
      const more = confirming ? (saysOnce(text) ? null : "always") : decision.forThread ? (saysAlways(text) ? "always" : "everything") : null;
      await this.#decide(card.thread.key, card.pending.id, decision.allow === "yes", more, confirming);
      if (this.#confirming) return;
      // "No, use the built-in one instead" is a no and an instruction.
      if (decision.kind !== "follow_up" && !(decision.allow === "no" && countWords(text) > 5) && !(decision.task && addsMore(text))) return;
      decision = { ...decision, kind: "follow_up", thread: this.#threads.get(card.thread.key) ?? decision.thread };
    }

    // Which model runs is a setting. The agent can't change it, so it is never passed on as work.
    const keepOpened = () => {
      if (earlier?.kind === "opened" && !this.#unfinished) this.#unfinished = { ...earlier, at: Date.now() };
    };
    if (decision.lists) return this.#tellModels(text, decision).finally(keepOpened);
    if (decision.model && !decision.task && !saysNew(text) && MODEL_KINDS.has(decision.kind)) return this.#changeModel(text, decision).finally(keepOpened);
    if (this.#archived.length && bringsBack(text) && (decision.control === "unarchive" || /thread|session/i.test(text) || this.#archived.some((thread) => mentions(text, { ...thread, projectName: "", lastReply: null }))) && !(decision.task && countWords(text) > 7)) return this.#control(text, "unarchive", decision);
    if (decision.control && !saysNew(text) && decision.kind !== "answer" && decision.kind !== "repeat" && (decision.kind !== "approval" || decision.allow === "unclear")) return this.#control(text, decision.control, decision).finally(keepOpened);

    switch (decision.kind) {
      case "approval":
        return card && !heard ? (begun || this.#knows(card) ? this.#askShort(card) : this.#ask(card)) : this.#speak("approvalAgain");
      case "answer": {
        if (!card?.question) return this.#speak("notSure");
        // The options were for another question.
        if (card !== asked?.card) return this.#ask(card);
        // "Other" is not an answer. What the user said is.
        const labels = decision.picked.filter((label) => !OTHER.test(label));
        const saidOther = labels.length < decision.picked.length;
        if (saidOther || (decision.ownAnswer && (!labels.length || card.question.multiple))) labels.push(await this.#o.director.instruction(text, [], this.#terms));
        if (!labels.length) return this.#speak("answerAgain");
        return this.#answer(card, labels);
      }
      case "new_task":
        // Work for a thread that was named goes to that thread, unless a new one was asked for.
        if ((decision.thread || decision.specific) && (decision.moved || !saysNew(text))) return this.#act(text, { ...decision, kind: "follow_up" }, asked, history, stops);
        return this.#start(text, decision, history, stops);
      case "follow_up":
      case "redirect": {
        const thread = this.#about(decision, true);
        // "Open the sidekick thread" only says which one. There is nothing to send yet.
        if (thread && !decision.task && !decision.model && !decision.moved && (decision.thread || decision.specific)) {
          this.#setFocus(thread);
          this.#unfinished = { kind: "opened", text, at: Date.now(), key: thread.key };
          return this.#speakText(this.#fill("onThread", { thread: shortTitle(thread.title) }));
        }
        if (!thread && (decision.specific ? this.#threads.size : this.#fitting(decision).length)) {
          // Sending work to the wrong thread is worse than one short question.
          this.#unfinished = { kind: "order", text, at: Date.now(), decision };
          return this.#askWhich(this.#choices(decision));
        }
        if (!thread) return this.#start(text, decision, history, stops);
        this.#noteOrder(text, decision, thread);
        const picked = decision.model ? await this.#pickModel(text, decision, this.#connector(thread.agent), thread.id, thread.projectId) : undefined;
        if (picked === null) return;
        const how = { ...(picked && { use: picked.use }), ...(decision.now && { now: true }) };
        this.#acknowledge(decision.kind === "redirect" ? "redirected" : "sent", thread);
        // The thread knows its own past, so only the new words are written down.
        const instruction = await this.#write(() => this.#o.director.instruction(text, [], this.#terms, this.#asSaid(thread), decision.model));
        if (this.#stoppedSince(stops, thread.key)) return;
        const connector = this.#connector(thread.agent);
        this.#setFocus(thread);
        // A request that is still waiting stays news, unless the work it belongs to is being thrown away.
        this.#dropNews(thread.key, decision.kind === "follow_up");
        this.#wanted.set(thread.key, { text: instruction, question: false, runsBefore: decision.kind === "follow_up" && thread.status === "running" ? 1 : 0 });
        await (decision.kind === "redirect" ? connector.redirect(thread.id, instruction, how) : connector.send(thread.id, instruction, how));
        // "Stop" came while the app was still handing it over.
        if (this.#stoppedSince(stops, thread.key)) return connector.stop(thread.id);
        this.#trace({ what: decision.kind === "redirect" ? "changed the plan" : "told the thread", thread: thread.title, instruction });
        this.#sent = { text: instruction, to: thread.title };
        return this.#show();
      }
      case "stop":
        return this.#stop(decision, focus, text);
      case "repeat":
        return this.#speakText(this.#lastSaid() ?? this.#line("nothingRunning"));
      case "question":
      case "more":
        return this.#lookUp(text, decision, asked, history);
      case "status":
      case "talk":
        return this.#status(text, decision, history);
    }
  }

  /**
   * The thread a request is about: the one named, else the current one. A question about an app or a
   * project goes to its latest thread, but work goes there only if there is no other. A thread that
   * was named and not found is never swapped for another one.
   */
  #about(decision: Decision, work = false): Thread | null {
    if (decision.thread) return decision.thread;
    if (decision.specific) return null;
    const fitting = this.#fitting(decision);
    const focus = this.#focused();
    if (focus && fitting.includes(focus)) return focus;
    if (!decision.project && !decision.agent) return null;
    return work && fitting.length > 1 ? null : (fitting[0] ?? null);
  }

  #inProject(thread: Thread, project: Project): boolean {
    return thread.projectName === project.name || (project.path === homedir() && this.#isHome(thread));
  }

  /** The threads in the app and project that were named, latest first. None if nothing was named. */
  #fitting(decision: Decision): Thread[] {
    const focus = this.#focused();
    if (!decision.project && !decision.agent && !decision.specific) return focus ? [focus] : [];
    return [...this.#threads.values()]
      .filter((thread) => (!decision.project || this.#inProject(thread, decision.project)) && (!decision.agent || thread.agent === decision.agent))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** What to offer when it isn't clear which thread is meant. Two threads with the same name are no choice. */
  #choices(decision: Decision): Thread[] {
    const fitting = this.#fitting(decision);
    const likely = decision.maybe.filter((thread) => !decision.agent || thread.agent === decision.agent);
    const list = decision.specific ? likely : [...likely, ...fitting];
    return list.filter((thread, i) => list.findIndex((other) => other.title === thread.title) === i);
  }

  #noteOrder(text: string, decision: Decision, thread: Thread): void {
    this.#lastOrder = { text, key: thread.key, decision, wasBusy: thread.status === "running" || thread.status === "waiting", at: Date.now() };
  }

  /** Answers from what the thread has written, and otherwise asks the thread itself. */
  async #lookUp(text: string, decision: Decision, asked: Asked | null, history: ChatMessage[]): Promise<void> {
    if (decision.several && decision.kind === "question") return this.#status(text, decision, history);
    const thread = this.#about(decision);
    // "What will that delete?" is about the request that was just read out.
    if (asked && decision.kind === "question" && (!thread || thread.key === asked.card.thread.key) && asked.card.pending.kind === "approval") return this.#status(text, decision, history);
    if (!thread) {
      if (!this.#threads.size) return this.#status(text, decision, history);
      this.#unfinished = { kind: "question", text, at: Date.now() };
      return this.#askWhich(decision.specific || decision.maybe.length > 1 ? this.#choices(decision) : this.#recent().slice(0, 2));
    }
    this.#setFocus(thread);
    const connector = this.#connector(thread.agent);
    const more = decision.kind === "more";
    // "Ask the media session what it did" becomes "What did you do?", whoever ends up answering.
    const [messages, question] = await Promise.all([connector.messages(thread.id, 14), more ? text : this.#o.director.instruction(text, [], this.#terms, this.#asSaid(thread), decision.model)]);
    const { known, couldKnow } = more ? { known: true, couldKnow: true } : await this.#o.director.knows(question, thread, messages);
    if (known) {
      this.#trace({ what: "answered from the thread", thread: thread.title });
      const speech = this.#beginSpeech();
      return this.#speakAll(this.#o.director.answer(question, thread, messages, history, this.#style, more, speech.signal), speech);
    }
    // Asking makes an agent work, so a remark that the microphone happened to pick up must not do it.
    // A thread that was named can always be asked.
    if (decision.openMic && !couldKnow && !decision.thread) return this.#trace({ what: "ignored", why: "nothing a thread could know", text });
    if (decision.openMic && !decision.openMic.mayAsk) {
      this.#unsure = { text, shown: this.#heard, asked, decision: { ...decision, openMic: { mayAsk: true } }, stops: this.#stops.length, at: Date.now() };
      return this.#speak("forMe");
    }
    if (!couldKnow && !decision.thread) return this.#status(text, decision, history);
    const picked = decision.model ? await this.#pickModel(text, decision, connector, thread.id, thread.projectId) : undefined;
    if (picked === null) return;
    this.#acknowledge("asking", thread);
    this.#noteOrder(text, decision, thread);
    this.#wanted.set(thread.key, { text: question, question: true, runsBefore: thread.status === "running" ? 1 : 0 });
    this.#trace({ what: "asked the thread", thread: thread.title, question });
    await connector.send(thread.id, question + JUST_ANSWER, picked && { use: picked.use });
    this.#sent = { text: question, to: thread.title };
    this.#show();
  }

  /** The model the user said, or null after telling them why it can't be used. */
  async #pickModel(text: string, decision: Heeded, connector: Connector, threadId: string | null, projectId: string): Promise<{ use: Use; label: string } | null> {
    const said = decision.modelText ?? text;
    const stuck = async (name: Phrase | MorePhrase, words: Record<string, string> = {}, known?: string) => {
      this.#unfinished = { kind: "model", text, at: Date.now(), decision, ...(known && { model: known }) };
      await this.#speakText(this.#fill(name, { app: connector.label, ...words }));
      return null;
    };
    if (!connector.models || !connector.useModel) return stuck("noModel");
    const { list, now, usual } = await connector.models(threadId, projectId);
    const { named, model: found, effort, between, providers } = decision.chosen ? { named: true, model: decision.chosen, effort: null, between: undefined, providers: undefined } : await this.#o.director.pick(said, list, now, usual, [...this.#threads.values()].some((one) => one.id === threadId && one.status === "failed"));
    // The provider in use may be the one that doesn't work, so the others are named first.
    const models = examples(list, list.find((one) => one.id === now?.model)?.provider, usual);
    const model = found ?? (named ? null : list.find((one) => one.id === (decision.modelId ?? now?.model)));
    this.#trace({ what: "picked a model", said, named, model: model?.id ?? null, effort });
    if (!model && providers) {
      const other = providers[0] ?? list.find((one) => one.id === now?.model);
      if (!other) return stuck("noModel");
      const from = listed((providers.length ? providers : [other]).map((one) => providerName(one.provider)));
      await this.#speakText(this.#fill(providers.length ? "whichProvider" : "oneProvider", { app: connector.label, model: other.name, providers: from }));
      if (providers.length) this.#unfinished = { kind: "provider", text, at: Date.now(), decision, rows: providers, asked: true };
      return null;
    }
    if (!model && between && between.length > 1) {
      this.#unfinished = { kind: "model", text, at: Date.now(), decision };
      await this.#speakText(this.#line("whichOf").replace("{a}", between[0]!.name).replace("{b}", between[1]!.name));
      return null;
    }
    if (!model) return models ? stuck("modelsThere", { models }) : stuck("noModel");
    // "Change the model" without saying to which one.
    if (!named && !effort && !decision.modelId) return models ? stuck("whichModel", { models }) : stuck("noModel");
    if (effort && model.efforts.length && !model.efforts.includes(effort)) return stuck("noEffort", { model: model.name, efforts: model.efforts.map(effortName).join(", ") }, model.id);
    // Nothing would change, so "done" would be a lie.
    if (effort && !model.efforts.length && !decision.task && model.id === now?.model) return void (await this.#speakText(this.#fill("noEffortSetting", { model: model.name }))), null;
    // The effort in use stays if the new model has it too. Otherwise that model's own usual one is used.
    const chosen = effort ?? now?.effort;
    const has = chosen && model.efforts.includes(chosen) ? chosen : undefined;
    return { use: { model: model.id, ...(has && { effort: has }) }, label: this.#modelLabel(model, list, has) };
  }

  /** With the provider, when the same model comes from several. Otherwise nobody knows which one is used. */
  #modelLabel(model: Model, list: Model[], effort?: string): string {
    const from = doubles(model, list).length > 1 ? providerName(model.provider) : "";
    const name = !from ? model.name : this.#style === "english" ? `${model.name} from ${from}` : `${model.name}, ${from}`;
    return effort ? `${name}, ${effortName(effort)}` : name;
  }

  /** "What DeepSeek models are there?" Only tells, and changes nothing. */
  async #tellModels(text: string, decision: Heeded): Promise<void> {
    const focus = this.#focused();
    const thread = decision.thread ?? (focus && (!decision.agent || focus.agent === decision.agent) ? focus : null);
    const connector = this.#connector(decision.agent ?? thread?.agent ?? this.#o.defaultAgent ?? "t3code");
    const app = connector.label;
    const { list, now, usual = [] } = (await connector.models?.(thread?.id ?? null, thread?.projectId ?? connector.projects()[0]?.id ?? "")) ?? { list: [], now: null };
    if (!list.length) return this.#speakText(this.#fill("noModel", { app }));
    const from = providerSaid(text, list);
    const there = from ? list.filter((one) => one.provider === from) : list;
    this.#trace({ what: "told the models", app, from: from ?? null, count: there.length });
    const some = (models: Model[]) => {
      const names = [...new Set(models.map((one) => one.name))];
      const told = examples(models, undefined, from ? [] : usual).split(", ");
      const left = names.filter((name) => !told.includes(name)).length;
      const place = from ? providerName(from) : app;
      return left ? this.#fill("someModels", { app: place, models: told.join(", "), count: String(left) }) : this.#fill("allModels", { app: place, models: listed(told) });
    };
    if (namesBrand(text)) {
      const likely = likelyModels(text, there, usual);
      const { model, between } = chooseModel(text, likely);
      // Several kinds of one brand: name those, and not the whole list.
      if (!model) return this.#speakText(between.length || likely.length ? some(likely) : this.#fill("noModel", { app }));
      const rows = doubles(model, list);
      const current = list.find((one) => one.id === now?.model);
      if (thread && rows.length > 1) {
        this.#unfinished = { kind: "provider", text: `Change the model to ${model.name}`, at: Date.now(), decision: { ...decision, kind: "follow_up", lists: false, model: true, task: false, thread, specific: true }, rows };
      }
      const uses = thread && current && rows.some((one) => one.id === current.id) ? ` ${this.#fill("uses", { thread: shortTitle(thread.title), model: this.#modelLabel(current, list) })}` : "";
      return this.#speakText(this.#fill("fromProviders", { app, model: model.name, providers: listed(rows.map((one) => providerName(one.provider))) }) + uses);
    }
    if (/providers?/i.test(text) && !from) {
      const providers = [...new Set([...usual, ...list.map((one) => one.provider)])].filter((one) => list.some((model) => model.provider === one));
      return this.#speakText(this.#fill("fromProviders", { app, model: `${list.length} models`, providers: listed(providers.slice(0, 6).map(providerName)) }));
    }
    return this.#speakText(some(there));
  }

  /** Changes or tells the model of a thread. */
  async #changeModel(text: string, decision: Heeded): Promise<void> {
    // "In T3 Code, change the model" is about what just ran there. The answer names the thread.
    const recent = decision.agent && !decision.specific ? this.#fitting(decision).find((one) => Date.now() - one.updatedAt < 10 * 60_000) : null;
    const thread = this.#about(decision, true) ?? recent;
    if (!thread) {
      this.#unfinished = { kind: "order", text, at: Date.now(), decision };
      return this.#askWhich(this.#choices(decision));
    }
    const connector = this.#connector(thread.agent);
    this.#setFocus(thread);
    const title = shortTitle(thread.title);
    if (decision.kind === "question" || decision.kind === "status") {
      const { list, now } = (await connector.models?.(thread.id, thread.projectId)) ?? { list: [], now: null };
      const used = list.find((one) => one.id === now?.model);
      const name = used ? this.#modelLabel(used, list, now?.effort) : now?.model.split("/").at(-1);
      if (!name) return this.#speakText(this.#fill("noModel", { app: connector.label }));
      return this.#speakText(this.#fill("uses", { thread: title, model: name }));
    }
    const picked = await this.#pickModel(text, decision, connector, thread.id, thread.projectId);
    if (!picked) return;
    const before = (await connector.models?.(thread.id, thread.projectId))?.now;
    await connector.useModel?.(thread.id, picked.use);
    this.#lastOrder = { text, key: thread.key, decision, wasBusy: false, at: Date.now(), restore: async () => void (before && (await connector.useModel?.(thread.id, before))) };
    this.#trace({ what: "changed the model", thread: thread.title, to: picked.label });
    return this.#speakText(this.#fill("nowUses", { thread: title, model: picked.label }));
  }

  /** Done to the thread itself, by the app and not by the agent. */
  async #control(text: string, control: Control, decision: Heeded): Promise<void> {
    if (control === "unarchive") {
      const name = threadNamed(text) ?? text.toLowerCase();
      const last = this.#archived.findLast((thread) => thread.title.toLowerCase().split(/\s+/).some((part) => part.length > 3 && name.includes(part))) ?? this.#archived.at(-1);
      if (!last) return this.#speak("whichThread");
      await this.#connector(last.agent).archive?.(last.id, false);
      this.#archived.splice(this.#archived.indexOf(last), 1);
      return this.#speakText(this.#fill("unarchived", { thread: shortTitle(last.title) }));
    }
    const thread = this.#about(decision, true);
    if (!thread) {
      this.#unfinished = { kind: "order", text, at: Date.now(), decision };
      return this.#askWhich(this.#choices(decision));
    }
    const connector = this.#connector(thread.agent);
    if (control === "plan") this.#planning.add(thread.key);
    // "Go ahead and implement it" is work, unless the thread was only planning.
    if (control === "build" && !this.#planning.delete(thread.key) && !/plan|प्लान/iu.test(text)) return this.#act(text, { ...decision, control: null, task: true }, null, [...this.#history], this.#stops.length);
    const words = { thread: shortTitle(thread.title), app: connector.label };
    this.#setFocus(thread);
    this.#lastOrder = null;
    this.#trace({ what: "control", control, thread: thread.title });
    switch (control) {
      case "archive":
        if (!connector.archive) break;
        // Work that is going on is never thrown away in passing.
        if (thread.status === "running" || thread.status === "waiting") return this.#speakText(this.#fill("stillWorking", words));
        await connector.archive(thread.id, true);
        this.#archived.push(thread);
        return this.#speakText(this.#fill("archived", words));
      case "rename": {
        if (!connector.rename) break;
        const title = await this.#o.director.newName(text, thread);
        if (!title) return this.#speak("notSure");
        await connector.rename(thread.id, title);
        return this.#speakText(this.#fill("renamed", { title }));
      }
      case "compact":
        if (!connector.compact) break;
        await connector.compact(thread.id);
        return this.#speakText(this.#fill("compacting", words));
      case "plan":
      case "build":
        if (!connector.planMode) break;
        await connector.planMode(thread.id, control === "plan");
        return this.#speakText(this.#fill(control === "plan" ? "planOn" : "planOff", words));
      case "forget":
        if (!connector.forgetLast) break;
        return this.#speakText(this.#fill((await connector.forgetLast(thread.id)) ? "forgot" : "nothingQueued", words));
      case "changes": {
        if (!connector.changes) break;
        const { files, added, removed } = await connector.changes(thread.id);
        if (!files.length) return this.#speakText(this.#fill("noChanges", words));
        const names = [...new Set(files.map((file) => basename(file)))].slice(0, 3).join(", ");
        return this.#speakText(this.#fill("changes", { count: files.length === 1 ? "1 file" : `${files.length} files`, added: added === 1 ? "1 line" : `${added} lines`, removed: String(removed), names: files.length > 3 ? `${names}...` : names }));
      }
    }
    return this.#speakText(this.#fill("cannot", words));
  }

  #fill(name: Phrase | MorePhrase, words: Record<string, string>): string {
    return this.#line(name).replace(/\{(\w+)\}/g, (all, key: string) => words[key] ?? all);
  }

  async #start(text: string, decision: Heeded, history: ChatMessage[], stops: number): Promise<void> {
    const place = decision.noFolder ? "noFolder" : this.#place(decision);
    if (typeof place === "string") {
      if (place === "whichProject") this.#unfinished = { kind: "new_task", text, at: Date.now(), decision };
      return this.#speakText(this.#fill(place, { app: this.#connectors.get(decision.agent ?? this.#o.defaultAgent ?? "t3code")?.connector.label ?? "" }));
    }
    const { connector } = place;
    const project = place.add ? await connector.addProject!(place.project.name, place.project.path) : place.project;
    const picked = decision.model ? await this.#pickModel(text, decision, connector, null, project.id) : undefined;
    if (picked === null) return;
    const where = { project: project.path === homedir() ? HOME : project.name, app: connector.label };
    const use = { ...(picked && { use: picked.use }), ...(decision.control === "plan" && { plan: true }) };

    // "Open a new thread" is not work. The thread is opened, and nothing is sent to it.
    if (!decision.task) {
      if (!opensThread(text)) return this.#speak("notSure");
      const id = await connector.start({ projectId: project.id, title: "New thread", text: null, ...use });
      this.#focus = `${connector.agent}:${id}`;
      this.#unfinished = { kind: "opened", text, at: Date.now(), key: this.#focus };
      this.#trace({ what: "opened", app: connector.agent, project: project.name, ...(picked && { model: picked.label }) });
      this.#show();
      return this.#speakText(this.#fill("opened", where));
    }

    this.#speakText(picked ? this.#fill("startedWith", { ...where, model: picked.label }) : this.#fill("started", where)).catch((error) => this.#fail(error));
    const written = await this.#write(() =>
      Promise.all([this.#o.director.instruction(text, history, this.#terms, undefined, decision.model, where), this.#o.director.title(text).catch(() => "Voice task")]),
    );
    if (this.#stoppedSince(stops, null)) return;
    const [instruction, title] = written;
    const id = await connector.start({ projectId: project.id, title, text: instruction, ...use });
    // "Stop" was said while the thread was being created.
    if (this.#stoppedSince(stops, null)) return connector.stop(id);
    this.#focus = `${connector.agent}:${id}`;
    this.#wanted.set(this.#focus, { text: instruction, question: false, runsBefore: 0 });
    this.#lastOrder = { text, key: this.#focus, decision, wasBusy: false, at: Date.now() };
    this.#trace({ what: "started", app: connector.agent, project: project.name, title, instruction, ...(picked && { model: picked.label }) });
    this.#sent = { text: instruction, to: title };
    this.#lastProgress = Date.now();
    this.#show();
  }

  async #write<T>(write: () => Promise<T>): Promise<T> {
    this.#writing++;
    try {
      return await write();
    } finally {
      this.#writing--;
    }
  }

  /** Whether "stop" was said since then, for this thread or for everything. New work has no thread yet. */
  #stoppedSince(then: number, key: string | null): boolean {
    return this.#stops.slice(then).some((stop) => stop.key === null || stop.key === key);
  }

  /** Where new work goes: the app and project the user named, else their main app and the project they are in. */
  #place(decision: Decision): { connector: Connector; project: Project; /** The app doesn't know this folder yet. */ add?: boolean } | Phrase {
    const all = this.#projects();
    if (!all.length && !decision.project) return [...this.#connectors.values()].some(({ up }) => up) ? "noProject" : "notConnected";
    const agent = decision.agent ?? this.#o.defaultAgent;
    const main = all.filter(({ connector }) => connector.agent === agent);
    // An app the user asked for by name is never swapped for another one.
    const places = decision.agent ? main : [...main, ...all.filter((place) => !main.includes(place))];
    const at = (path: string | undefined) => places.find(({ project }) => project.path === path);

    if (decision.project) {
      const { name, path } = decision.project;
      const named = at(path) ?? places.find(({ project }) => project.name === name);
      if (named) return named;
      // Never quietly another folder than the one that was named.
      const up = [this.#connectors.get(agent ?? "t3code"), ...(decision.agent ? [] : this.#connectors.values())].filter((link) => link?.up).map((link) => link!.connector);
      const open = up.find((connector) => connector.anyFolder || connector.addProject);
      if (!open) return "noFolder";
      return open.anyFolder ? { connector: open, project: { id: path, name, path } } : { connector: open, project: { id: path, name: basename(path), path }, add: true };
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
    const all = [...this.#threads.values()].filter(busy);
    const running = decision.agent || decision.project ? this.#fitting({ ...decision, specific: false }).filter(busy) : all;
    const wasWriting = this.#writing > 0;
    this.#stops.push({ key: decision.thread?.key ?? null });
    const idle = decision.thread && !busy(this.#threads.get(decision.thread.key)) ? this.#line("notRunning").replace("{thread}", shortTitle(decision.thread.title)) : null;
    if (idle && !wasWriting && !decision.all) return this.#speakText(idle);
    // "Stop the search thread", and there is none. Stopping another one would be a guess.
    if (decision.specific && !decision.thread && !decision.all && !wasWriting && all.length) {
      this.#unfinished = { kind: "stop", text, at: Date.now() };
      return this.#askWhich(all);
    }
    if (!running.length) return this.#speak(wasWriting ? "stopped" : "nothingRunning");
    const named = decision.thread ?? (focus && running.includes(focus) ? focus : running.length === 1 ? running[0]! : null);
    const targets = decision.all ? running : named ? [named] : [];
    if (!targets.length) {
      if (!wasWriting) this.#unfinished = { kind: "stop", text, at: Date.now() };
      return wasWriting ? this.#speak("stopped") : this.#askWhich(running);
    }
    if (!targets.some(busy)) return this.#speak("nothingRunning");
    await Promise.all(targets.map((thread) => (this.#dropNews(thread.key), this.#connector(thread.agent).stop(thread.id))));
    return targets.length === 1 ? this.#speakText(this.#line("stoppedOne").replace("{thread}", shortTitle(targets[0]!.title))) : this.#speak("stopped");
  }

  /** Offers the likeliest two by name, so the user can just pick one. */
  #askWhich(threads: Thread[]): Promise<void> {
    const [a, b] = threads;
    if (!a || !b) return this.#speak("whichThread");
    return this.#speakText(this.#line("whichOf").replace("{a}", shortTitle(a.title)).replace("{b}", shortTitle(b.title)));
  }

  async #status(text: string, decision: Decision, history: ChatMessage[]): Promise<void> {
    if (decision.kind === "status" && ![...this.#connectors.values()].some(({ up }) => up)) return this.#speak("notConnected");
    if (decision.several || !decision.thread) await this.#learn();
    const thread = decision.several ? null : (decision.thread ?? this.#focused());
    if (decision.thread) this.#setFocus(decision.thread);
    if (thread && !thread.lastReply && thread.status !== "running") {
      const lastReply = await this.#connector(thread.agent).lastReply(thread.id).catch(() => null);
      if (lastReply) this.#threads.set(thread.key, { ...(this.#threads.get(thread.key) ?? thread), lastReply });
    }
    const speech = this.#beginSpeech();
    await this.#speakAll(this.#o.director.reply(text, this.#recent(), thread && (this.#threads.get(thread.key) ?? thread), history, this.#style, speech.signal), speech);
    // It was just told how this thread ended, so that is no news any more.
    if (thread && !speech.signal.aborted) this.#news = this.#news.filter((item) => item.key !== thread.key || (item.type !== "failed" && item.type !== "finished"));
    const waiting = [...this.#threads.values()].filter((entry) => entry.pending);
    if (thread?.pending && !decision.several && !speech.signal.aborted) {
      // It was just explained, so a yes or no now is about this one.
      this.#lastHeard = thread.key;
      this.#told = [...this.#told.filter((id) => id !== thread.pending!.id), thread.pending.id];
      this.#heardAt = Math.max(Date.now(), this.#playingUntil);
      this.#answerBy = this.#heardAt + this.#pace.answer;
    } else if (waiting.length > 1) this.#lastHeard = null; // Several were named, so a bare "yes" is read back first.
  }

  /** Looks up the last words of recent threads, which the live feed leaves out. */
  async #learn(): Promise<void> {
    const missing = this.#recent().slice(0, 15).filter((thread) => !thread.lastReply && thread.status !== "running" && !this.#learned.has(thread.key));
    await Promise.all(
      missing.map(async (thread) => {
        this.#learned.add(thread.key);
        const lastReply = await this.#connectors.get(thread.agent)?.connector.lastReply(thread.id).catch(() => null);
        const now = this.#threads.get(thread.key);
        if (lastReply && now && !now.lastReply) this.#threads.set(thread.key, { ...now, lastReply });
      }),
    );
  }

  async #decide(key: string, pendingId: string, allow: boolean, more: "always" | "everything" | null = null, sure = false): Promise<void> {
    const thread = this.#threads.get(key);
    const pending = thread?.pending;
    this.#confirming = null;
    if (!thread || pending?.id !== pendingId || pending.kind !== "approval") return this.#speak("changed");
    const connector = this.#connector(thread.agent);
    // "Everything in this thread" is less than "always in this project", so one is not used for the other.
    const always = allow && more && pending.always && (more === "always" || pending.always.scope === "thread") ? pending.always : null;
    const covers = spokenList(always?.covers ?? []);
    // This stays after today, and one word can be misheard.
    if (always?.scope === "project" && !sure && !harmlessAlways(always.covers)) {
      return this.#askSure(this.#cardFor(thread)!);
    }
    this.#trace({ what: allow ? "allowed" : "refused", thread: thread.title, request: pending.detail, ...(always && { always: always.scope, covers }) });
    // Dropped before it is sent: the thread's next request can be here before the app has answered.
    const reminders = this.#news.filter((news) => news.key === key && news.type === "approval");
    this.#news = this.#news.filter((news) => !reminders.includes(news));
    try {
      await connector.approve(thread.id, pendingId, allow, Boolean(always));
    } catch (error) {
      this.#news.push(...reminders);
      throw error;
    }
    this.#setFocus(thread);
    if (always) return this.#speakText(this.#fill(always.scope === "thread" ? "allowedThread" : "allowedAlways", { app: connector.label, covers }));
    if (allow && more) return this.#speakText(this.#fill("onlyOnce", { app: connector.label }));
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
        void this.#learn();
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
    if (!thread.pending || thread.pending.id !== before?.pending?.id) this.#news = this.#news.filter((news) => news.key !== thread.key || !["approval", "question", "progress"].includes(news.type));
    if (thread.pending && thread.pending.id !== before?.pending?.id) {
      if (isNews) this.#tell({ key: thread.key, type: thread.pending.kind, at: Date.now() });
    } else if (before?.pending && !thread.pending && this.#lastHeard === thread.key) this.#answerBy = 0;
    if (thread.pending) {
      // Already dealt with above.
    } else if (isNews && before && (before.status === "running" || before.status === "waiting")) {
      if (thread.status === "finished" || thread.status === "failed") {
        this.#dropNews(thread.key);
        // After a reconnect the same ending can arrive twice.
        const last = this.#done.get(thread.key);
        this.#done.set(thread.key, { reply: thread.lastReply, at: Date.now() });
        if (last && last.reply === thread.lastReply && Date.now() - last.at < 10_000) return this.#show();
        const wanted = this.#wanted.get(thread.key);
        const ready = wanted !== undefined && wanted.runsBefore-- <= 0;
        if (ready) this.#wanted.delete(thread.key);
        const type = thread.status === "finished" && ready && wanted.question ? "answer" : thread.status;
        this.#tell({ key: thread.key, type, ...(ready && { text: wanted.text }), at: Date.now() });
      } else if (thread.status === "stopped") this.#dropNews(thread.key);
    }
    this.#show();
  }

  /** Held for a moment: if the agent finishes or asks something right after, that is what matters. */
  #progress(key: string, text: string): void {
    if (key !== this.#focus || this.#wanted.get(key)?.question || Date.now() - this.#lastProgress < this.#pace.progressEvery) return;
    this.#news = this.#news.filter((news) => news.type !== "progress");
    this.#tell({ key, type: "progress", text, at: Date.now() + this.#pace.progressHold });
  }

  #tell(news: News): void {
    this.#news.push(news);
    this.#news.sort((a, b) => URGENCY[a.type] - URGENCY[b.type] || a.at - b.at);
    this.#nextNews();
  }

  #dropNews(key: string, keepRequests = false): void {
    this.#news = this.#news.filter((news) => news.key !== key || (keepRequests && (news.type === "approval" || news.type === "question")));
  }

  #nextNews(): void {
    clearTimeout(this.#newsTimer);
    if (this.#closed || this.#heldSince || !this.#news.length || this.#turn || this.#speech || this.#over || this.#half) return;
    const now = Date.now();
    const wait = Math.max(this.#playingUntil + this.#pace.gap - now, this.#answerBy - now, 0);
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
      case "failed":
        return { type: "failed", thread };
      case "finished": {
        const told = this.#toldAbout.get(thread.key);
        return { type: "finished", thread, ...(news.text && { asked: news.text }), ...(told && { told }) };
      }
      case "answer":
        return { type: "answer", thread, asked: news.text ?? "" };
      case "progress":
        return thread.status === "running" && news.text ? { type: "progress", thread, text: news.text } : null;
    }
  }

  async #announce(event: Announcement, news: News): Promise<void> {
    const { thread } = event;
    if (event.type === "progress") this.#lastProgress = Date.now();
    const speech = this.#beginSpeech();
    let started = false;
    // By now the thread can have another request, and that one has to be read out.
    const known = Boolean(news.known) && news.known === thread.pending?.id;
    const sure = known && Boolean(news.sure);
    if (event.type === "approval" && !sure) this.#confirming = null;
    const reading: Reading = { key: thread.key, pendingId: thread.pending?.id ?? null, from: 0, until: 0, speech, sound: 0, known, sure };
    // The talk moves to this thread only once the user can hear it.
    const onHeard = () => {
      started = true;
      reading.from = Date.now();
      reading.sound = this.#left();
      this.#reading = reading;
      this.#setFocus(this.#threads.get(thread.key) ?? thread);
      if (this.#muted) (reading.until = reading.from), this.#countHeard();
    };
    const always = thread.pending?.kind === "approval" ? thread.pending.always : null;
    const lines = sure ? [this.#fill("sureAlways", { covers: spokenList(always?.covers ?? []) })] : known ? [this.#fill("allowShort", { thread: shortTitle(thread.title) })] : this.#o.director.announce(event, this.#style, speech.signal);
    const failed = await this.#speakAll(lines, speech, onHeard).then(
      () => false,
      (error) => (this.#fail(error), true),
    );
    if (started && !speech.signal.aborted) {
      reading.until = Math.max(this.#playingUntil - (this.#heldSince ? HELD_MS : 0), reading.from);
      if (thread.pending) this.#answerBy = reading.until + this.#pace.answer;
      this.#settle();
    }
    // A request is over once it is answered. Kept here, "it wants to run npm test" came back when the thread was done.
    if (started && !["progress", "approval", "question"].includes(event.type)) this.#toldAbout.set(thread.key, this.#said);
    if (started || event.type === "progress") return;
    // Cut off before the first word, or nothing came out: it is still news.
    const tries = (news.tries ?? 0) + (failed || !speech.signal.aborted ? 1 : 0);
    if (tries < 5 && !this.#news.some((item) => item.key === news.key && item.type !== "progress")) {
      this.#tell({ ...news, tries, at: tries > (news.tries ?? 0) ? Date.now() + this.#pace.retry * 3 ** tries : news.at });
    }
  }

  /**
   * Decides whether what was being read out counts as heard: all of it, or most of it when the user
   * cut in. A request that has only just begun does not count, so a "yes" meant for the one before
   * it can never land on it.
   */
  #countHeard(): void {
    const reading = this.#reading;
    if (!reading) return;
    const enough = this.#heardMost(reading);
    this.#reading = null;
    if (enough) {
      this.#heardAt = Date.now();
      this.#lastHeard = reading.key;
      if (reading.pendingId) this.#told = [...this.#told.filter((id) => id !== reading.pendingId), reading.pendingId].slice(-50);
      return;
    }
    const pending = this.#threads.get(reading.key)?.pending;
    if (pending && pending.id === reading.pendingId && !this.#news.some((item) => item.key === reading.key && item.type === pending.kind)) {
      // The user cut it off, so they know of it. They are only reminded.
      if (pending.kind === "approval" && this.#hasBegun(reading)) this.#noteCutOff(pending.id);
      this.#news.push({ key: reading.key, type: pending.kind, at: Date.now(), ...(pending.kind === "approval" && (reading.known || this.#hasBegun(reading)) && { known: pending.id }) });
    }
  }

  /** Reads a request out before it can be answered. */
  async #ask(card: Card, known?: string): Promise<void> {
    const news: News = { key: card.thread.key, type: card.pending.kind, at: Date.now(), ...(known && { known }) };
    const event = this.#announcement(news);
    if (!event) return this.#speak("changed");
    this.#news = this.#news.filter((item) => item.key !== card.thread.key);
    return this.#announce(event, news);
  }

  /** Asks back before something is allowed for good. */
  async #askSure(card: Card): Promise<void> {
    const news: News = { key: card.thread.key, type: "approval", at: Date.now(), known: card.pending.id, sure: true };
    const event = this.#announcement(news);
    if (!event) return this.#speak("changed");
    this.#confirming = { pendingId: card.pending.id, at: Date.now() };
    this.#noteCutOff(card.pending.id);
    this.#news = this.#news.filter((item) => item.key !== news.key || item.type !== "approval");
    return this.#announce(event, news);
  }

  #noteCutOff(id: string): void {
    this.#cutOff = [...this.#cutOff.filter((one) => one !== id), id].slice(-50);
  }

  /** The user cut this request off before, so it is not read out in full again. */
  #knows(card: Card): boolean {
    return this.#cutOff.includes(card.pending.id);
  }

  /** For a request that was read out before, or that the user cut off. */
  #askShort(card: Card): Promise<void> {
    return this.#ask(card, card.pending.id);
  }

  /** What a "yes" would answer right now. With an open microphone it also has to come soon enough. */
  #asked(openMic = false, cutOff: Reading | null = this.#reading): Asked | null {
    const card = this.#card();
    if (!card) return null;
    const reading = this.#reading;
    if (reading && reading.pendingId === card.pending.id && this.#heardMost(reading)) return { card, heard: true };
    const heard = this.#told.includes(card.pending.id) && this.#lastHeard === card.thread.key && (!reading || reading.key === card.thread.key);
    const cut = cutOff?.pendingId === card.pending.id ? cutOff : null;
    const begun = cut !== null && this.#hasBegun(cut);
    return { card, begun, known: cut !== null && cut.known && !cut.sure, sure: cut !== null && cut.sure, heard: heard && (!openMic || Date.now() - this.#heardAt < YES_WINDOW_MS) };
  }

  /** Enough was heard to know that this request is being read out, and not the one before it. */
  #hasBegun(reading: Reading): boolean {
    return reading.from > 0 && this.#played(reading) > BEGUN_MS;
  }

  /** How much of it was really heard, in ms. When sound comes late there is silence in between, which doesn't count. */
  #played(reading: Reading): number {
    return reading.sound - this.#left();
  }

  /** How much sound is still to be played, in ms. While it is held, that stays the same. */
  #left(): number {
    return Math.max(0, this.#heldSince ? this.#playingUntil - HELD_MS - this.#heldSince : this.#playingUntil - Date.now());
  }

  #heardMost(reading: Reading): boolean {
    return reading.until > 0 && this.#played(reading) >= reading.sound * MOSTLY;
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

  #line(name: Phrase | MorePhrase): string {
    return (this.#style === "english" ? ENGLISH[name] : this.#language.lines[name]) ?? ENGLISH[name] ?? "";
  }

  async #speak(name: Phrase): Promise<void> {
    return this.#speakText(this.#line(name));
  }

  /** Said straight away, while the work it is about carries on. */
  #acknowledge(name: Phrase, thread?: Thread): void {
    // Naming the thread tells the user it went to the right one.
    this.#speakText(this.#line(name).replace("{thread}", thread ? shortTitle(thread.title) : "")).catch((error) => this.#fail(error));
  }

  async #speakText(text: string): Promise<void> {
    const speech = this.#beginSpeech();
    return this.#speakAll([text], speech);
  }

  #beginSpeech(): AbortController {
    this.#speech?.abort();
    this.#sampling = false;
    this.#speech = new AbortController();
    return this.#speech;
  }

  async #speakAll(sentences: Iterable<string> | AsyncIterable<string>, speech: AbortController, onHeard?: () => void, as?: { language: string; speaker: string }): Promise<void> {
    const lines: Promise<void>[] = [];
    let said = "";
    try {
      for await (const sentence of sentences) {
        if (speech.signal.aborted) return;
        said = said ? `${said} ${sentence}` : sentence;
        this.#said = said;
        this.#lastTalk = Date.now();
        this.#show();
        // Never talk over the user. They can still read it.
        if (this.#closed) return;
        if (this.#state === "listening") continue;
        if (this.#muted) {
          onHeard?.();
          onHeard = undefined;
          continue;
        }
        const line = { id: ++this.#lineId, text: romanize(sentence), first: said === sentence };
        const play = (mp3: Uint8Array, seconds: number) => {
          if (!this.#play(mp3, seconds, speech, line)) return;
          onHeard?.();
          onHeard = undefined;
        };
        lines.push(this.#o.voice.say(sentence, play, as?.language ?? (this.#style === "english" ? "en-IN" : this.#language.code), as?.speaker));
        lines.at(-1)!.then(() => speech.signal.aborted || this.emit("lineEnd", line.id), () => {});
      }
      await Promise.all(lines);
    } catch (error) {
      if (!speech.signal.aborted) throw error;
    } finally {
      if (said) {
        // A sample of a voice is not part of the conversation.
        if (!as) this.#remember("assistant", said);
        this.#lines = [...this.#lines, said].slice(-60);
        this.#trace({ what: "said", text: said, cut: speech.signal.aborted });
      }
      if (this.#speech === speech) this.#speech = null;
      this.#settle();
    }
  }

  #play(mp3: Uint8Array, seconds: number, speech: AbortController, line: Line): boolean {
    if (this.#closed || speech.signal.aborted || this.#muted || this.#state === "listening") return false;
    this.#lastTalk = Date.now();
    this.#playingUntil = Math.max(this.#playingUntil, Date.now()) + seconds * 1000;
    if (this.#reading?.speech === speech) this.#reading.sound += seconds * 1000;
    this.#set("speaking");
    this.#time("sound");
    this.#waitingSince = 0;
    this.emit("audio", mp3, line);
    return true;
  }

  /** The widget says how much it still has to play, in ms. It starts a little later than the sound arrives, and waits when it runs out. */
  playing(left: number, gap: number): void {
    if (gap > 0) this.#trace({ what: "sound came too late", ms: Math.round(gap) });
    if (this.#heldSince || this.#playingUntil <= Date.now() || !(left < 600_000)) return;
    const more = Date.now() + left - this.#playingUntil;
    if (more <= 0) return;
    this.#playingUntil += more;
    if (!this.#reading?.until) return;
    // Not heard yet, so not answered yet either.
    this.#reading.until += more;
    if (this.#answerBy) this.#answerBy += more;
  }

  #quiet(): void {
    this.#countHeard();
    this.#heldSince = 0;
    this.#answerBy = 0; // The user is here, so there is no need to hold back other news.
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
      // While it is held nobody knows when it ends. This runs again when it carries on.
      if (left > 0 && !this.#heldSince) setTimeout(() => this.#settle(), left + 10);
      return;
    }
    // While the announcement is still being wrapped up, its length is not known yet.
    if (this.#reading?.until) this.#countHeard();
    this.#set("idle");
    this.#nextNews();
  }

  #set(state: State): void {
    this.#state = state;
    this.#show();
  }

  #show(): void {
    if (this.#closed) return;
    this.emit("view", this.view);
  }

  #trace(entry: Trace): void {
    this.emit("trace", entry);
  }

  #time(step: "heard" | "understood" | "sound"): void {
    if (this.#waitingSince) this.emit("timing", step, Date.now() - this.#waitingSince);
  }

  #fail(error: unknown): void {
    this.#problem = error instanceof Error ? error.message : "Something went wrong.";
    this.#trace({ what: "problem", text: this.#problem });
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
    if (!link?.up) throw new Error(ENGLISH.notConnected);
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
