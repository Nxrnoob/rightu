// Speech to text over one connection that stays open between sentences.
import { problem, SarvamError } from "./api.ts";

const URL_BASE = "wss://api.sarvam.ai/speech-to-text-realtime/ws";
export const MIC_RATE = 16_000;
const KEEP_ALIVE_MS = 20_000;
const FINAL_TIMEOUT_MS = 8000;
const LAST_PART_MS = 900;
const SLACK_S = 0.06;

interface Message {
  event: string;
  text?: string;
  language?: string;
  language_confidence?: number | string;
  /** How much sound on this connection the words cover, in seconds. */
  end_s?: number;
  code?: string;
  message?: string;
  is_fatal?: boolean;
  status_code?: number;
}

export interface HeardText {
  text: string;
  /** Only when listening on "auto". */
  language: string | null;
  confidence: number;
}

interface Turn {
  partial?: (text: string) => void;
  resolve: (heard: HeardText) => void;
  reject: (error: Error) => void;
  /** Where its sound begins on this connection, in seconds. */
  from: number;
  /** After about 18 seconds Sarvam closes a part and goes on with the next one. */
  parts: Message[];
  ended: boolean;
}

export interface EarsOptions {
  key: string;
  /** "hi-IN" also hears English and Hinglish. "auto" mixes up short words like "और" and "or". */
  language: string;
}

export class Ears {
  #options: EarsOptions;
  #ws: WebSocket | null = null;
  #connecting: WebSocket | null = null;
  #ready: Promise<void> | null = null;
  #ping: NodeJS.Timeout | undefined;
  #turn: Turn | null = null;
  #terms: string[] = [];
  #sentTerms = "";
  #lastFrame = 0;
  /** Audio that arrived before the connection was ready. */
  #held: string[] = [];
  /** Sound sent on this connection, in seconds. */
  #seconds = 0;

  constructor(options: EarsOptions) {
    this.#options = options;
  }

  /** Words to listen for, such as file names. Sarvam takes at most 50, of up to 64 characters. */
  setTerms(terms: string[]): void {
    this.#terms = [...new Set(terms.map((term) => term.trim()).filter((term) => term && term.length <= 64))].slice(0, 50);
  }

  warm(): Promise<void> {
    if (this.#ready) return this.#ready;
    const ready = this.#open();
    this.#ready = ready;
    ready.catch(() => {
      if (this.#ready === ready) this.#ready = null;
    });
    return ready;
  }

  /** Starts a sentence. Audio can be sent straight away, even while still connecting. */
  begin(partial?: (text: string) => void): Promise<HeardText> {
    this.#turn?.reject(new Error("A new sentence started"));
    this.#held = [];
    // Pings are answered, so a long quiet means the computer slept and the connection is dead.
    if (this.#ws && Date.now() - this.#lastFrame > KEEP_ALIVE_MS * 2) this.#drop();
    const words = new Promise<HeardText>((resolve, reject) => {
      this.#turn = { ...(partial && { partial }), resolve, reject, from: this.#seconds, parts: [], ended: false };
    });
    this.#send({ event: "speech_start" });
    return words;
  }

  audio(pcm: Uint8Array): void {
    if (!this.#turn) return;
    this.#seconds += pcm.byteLength / 2 / MIC_RATE;
    this.#send({ event: "audio_input", audio: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString("base64") });
  }

  end(): void {
    const turn = this.#turn;
    if (!turn || turn.ended) return;
    turn.ended = true;
    this.#send({ event: "speech_end" });
    // Everything may have been covered by a part that came just before.
    if (this.#covers(turn.parts.at(-1))) setTimeout(() => this.#turn === turn && this.#finish(turn), LAST_PART_MS);
    setTimeout(() => {
      if (this.#turn !== turn) return;
      if (turn.parts.length) return this.#finish(turn);
      this.#turn = null;
      turn.reject(new SarvamError("Sarvam took too long to hear that.", 0));
      this.#drop();
    }, FINAL_TIMEOUT_MS);
  }

  /** Throws the current sentence away. */
  cancel(): void {
    if (!this.#turn) return;
    this.#turn = null;
    this.#drop();
  }

  close(): void {
    this.cancel();
    this.#drop();
  }

  #drop(): void {
    clearInterval(this.#ping);
    const sockets = [this.#ws, this.#connecting];
    this.#ws = null;
    this.#connecting = null;
    this.#ready = null;
    for (const ws of sockets) ws?.close();
    this.#held = [];
    this.#seconds = 0;
  }

  #send(message: object): void {
    const text = JSON.stringify(message);
    if (this.#ws?.readyState === WebSocket.OPEN && this.#held.length === 0) return this.#ws.send(text);
    this.#held.push(text);
    this.warm().catch((error: Error) => this.#fail(error));
  }

  #fail(error: Error): void {
    const turn = this.#turn;
    this.#turn = null;
    turn?.reject(error);
  }

  async #open(): Promise<void> {
    const query = new URLSearchParams({
      model: "saaras:v4",
      language_code: this.#options.language,
      mode: "codemix",
      stream_type: "fast",
      endpointing: "manual",
      encoding: "linear16",
      sample_rate: String(MIC_RATE),
      return_timestamps: "true",
    });
    if (this.#terms.length) query.set("keyterms", JSON.stringify(this.#terms));
    this.#sentTerms = JSON.stringify(this.#terms);
    const ws = openSocket(`${URL_BASE}?${query}`, this.#options.key);
    this.#connecting = ws;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => (reject(new SarvamError("Can't reach Sarvam. Check the internet connection.", 0)), ws.close()), 8000);
      ws.onmessage = (event) => {
        this.#lastFrame = Date.now();
        const message = JSON.parse(String(event.data)) as Message;
        if (message.event === "session.begin") {
          clearTimeout(timer);
          resolve();
        } else if (message.event === "error" && message.is_fatal) {
          clearTimeout(timer);
          reject(new SarvamError(message.status_code ? problem(message.status_code) : `Sarvam: ${message.message ?? message.code}`, message.status_code ?? 0));
        } else this.#receive(message);
      };
      ws.onclose = (event) => {
        clearTimeout(timer);
        const error = new SarvamError(event.code === 1003 ? problem(403) : "The speech connection closed.", 0);
        reject(error);
        if (this.#ws !== ws) return;
        this.#drop();
        this.#fail(error);
      };
    });
    if (this.#connecting !== ws) return ws.close(); // dropped while it was opening
    this.#connecting = null;
    this.#ws = ws;
    this.#ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('{"event":"ping"}'), KEEP_ALIVE_MS);
    for (const text of this.#held.splice(0)) ws.send(text);
  }

  #receive(message: Message): void {
    const turn = this.#turn;
    if (message.event === "transcript.partial" && message.text) turn?.partial?.(join([...(turn.parts.map((part) => part.text ?? "")), message.text]));
    if (message.event !== "transcript.final" || !turn) return;
    // Words for sound from before this sentence belong to one that was given up.
    if (message.end_s !== undefined && message.end_s <= turn.from + SLACK_S) return;
    turn.parts.push(message);
    if (turn.ended && this.#covers(message)) this.#finish(turn);
  }

  #covers(part: Message | undefined): boolean {
    return part !== undefined && (part.end_s === undefined || part.end_s >= this.#seconds - SLACK_S);
  }

  #finish(turn: Turn): void {
    this.#turn = null;
    const main = turn.parts.reduce((longest, part) => ((part.text?.length ?? 0) > (longest.text?.length ?? 0) ? part : longest), turn.parts[0]!);
    turn.resolve({ text: join(turn.parts.map((part) => part.text ?? "")), language: main.language ?? null, confidence: Number(main.language_confidence) || 0 });
    this.#updateTerms();
  }

  /** New terms are sent between sentences, over the same connection. */
  #updateTerms(): void {
    const terms = JSON.stringify(this.#terms);
    if (terms === this.#sentTerms) return;
    this.#sentTerms = terms;
    this.#ws?.send(JSON.stringify({ event: "config.update", keyterms: this.#terms }));
  }
}

/** A part ends in the middle of a sentence, but gets a full stop and the next one a capital letter. */
export function join(parts: string[]): string {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce((text, part) => (text ? `${text.replace(/[.।]$/, "")} ${/^(?:I\b|[A-Z][\w-]*[A-Z])/.test(part) ? part : part[0]!.toLowerCase() + part.slice(1)}` : part), "");
}

/** Node's WebSocket takes headers as a second argument, which the browser types don't know about. */
export function openSocket(url: string, key: string): WebSocket {
  return new WebSocket(url, { headers: { "api-subscription-key": key } } as unknown as string[]);
}
