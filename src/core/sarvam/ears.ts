// Speech to text over one connection that stays open between sentences.
import { problem, SarvamError } from "./api.ts";

const URL_BASE = "wss://api.sarvam.ai/speech-to-text-realtime/ws";
export const MIC_RATE = 16_000;
const KEEP_ALIVE_MS = 20_000;
const FINAL_TIMEOUT_MS = 8000;

interface Message {
  event: string;
  text?: string;
  language?: string;
  language_confidence?: number | string;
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
      this.#turn = { ...(partial && { partial }), resolve, reject };
    });
    this.#send({ event: "speech_start" });
    return words;
  }

  audio(pcm: Uint8Array): void {
    if (this.#turn) this.#send({ event: "audio_input", audio: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString("base64") });
  }

  end(): void {
    const turn = this.#turn;
    if (!turn) return;
    this.#send({ event: "speech_end" });
    setTimeout(() => {
      if (this.#turn !== turn) return;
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
    if (message.event === "transcript.partial" && message.text) this.#turn?.partial?.(message.text);
    if (message.event !== "transcript.final") return;
    const turn = this.#turn;
    this.#turn = null;
    turn?.resolve({ text: (message.text ?? "").trim(), language: message.language ?? null, confidence: Number(message.language_confidence) || 0 });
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

/** Node's WebSocket takes headers as a second argument, which the browser types don't know about. */
export function openSocket(url: string, key: string): WebSocket {
  return new WebSocket(url, { headers: { "api-subscription-key": key } } as unknown as string[]);
}
