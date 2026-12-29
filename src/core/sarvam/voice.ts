// Text to speech. One connection stays open. Sarvam can't cancel a sentence, so an
// interruption closes the connection and the next sentence uses a fresh one.
// The sound comes as MP3. Plain sound needs six times as much, and on a poor connection it came
// slower than it was spoken.
import { FRAME_S, frames } from "../mp3.ts";
import { problem, SarvamError } from "./api.ts";
import { openSocket } from "./ears.ts";

const URL_BASE = "wss://api.sarvam.ai/text-to-speech/ws?model=bulbul:v4-flash&send_completion_event=true";
export const VOICE_RATE = 24_000;
const KEEP_ALIVE_MS = 20_000;
/** With nothing coming in for this long, a sentence is asked for once more on a fresh connection. */
const STALL_MS = 5000;
const SILENCE_TIMEOUT_MS = 8000;

/** Written "Rightu", some voices drop the end of the name and say "Right". On screen it stays as it is. */
const aloud = (text: string) => text.replace(/\brightu\b/gi, "Rightuhh");

interface Message {
  type: "audio" | "event" | "error";
  data: { audio?: string; message?: string; code?: number };
}

interface Line {
  text: string;
  /** Decides how numbers are read: "2" is "two" in English and "do" in Hindi. */
  language: string;
  /** Only this sentence is spoken by another voice. */
  speaker: string | undefined;
  audio: (mp3: Uint8Array, seconds: number) => void;
  /** Sound passed on so far, in frames. */
  given: number;
  /** After a new try, the frames that were already passed on. */
  skip: number;
  again: boolean;
  resolve: () => void;
  reject: (error: Error) => void;
  timer?: NodeJS.Timeout;
}

export interface VoiceOptions {
  key: string;
  /** A Bulbul v4 Flash voice, such as "simran_enhi_companion". */
  speaker: string;
  language: string;
  pace?: number;
}

export class Voice {
  #options: VoiceOptions;
  #ws: WebSocket | null = null;
  #ready: Promise<WebSocket> | null = null;
  #ping: NodeJS.Timeout | undefined;
  #lines: Line[] = [];
  /** The start of a frame whose end is still on its way. */
  #rest: Uint8Array = new Uint8Array();
  /** The settings the open connection has now. */
  #set = "";

  constructor(options: VoiceOptions) {
    this.#options = options;
  }

  async warm(): Promise<void> {
    await this.#connect();
  }

  /** Speaks one sentence. `audio` gets whole MP3 frames as they are made. Sentences are spoken in order. */
  say(text: string, audio: (mp3: Uint8Array, seconds: number) => void, language = this.#options.language, speaker?: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.#lines.push({ text, language, speaker, audio, given: 0, skip: 0, again: false, resolve, reject });
      if (this.#lines.length === 1) void this.#next();
    });
  }

  /** Changes the voice for everything said from now on. */
  speakAs(speaker: string, language: string): void {
    this.#options = { ...this.#options, speaker, language };
  }

  /** Goes quiet now and drops everything that was waiting. */
  hush(): void {
    const lines = this.#lines.splice(0);
    if (!lines.length) return;
    for (const line of lines) (clearTimeout(line.timer), line.resolve());
    this.#drop();
    this.#connect().catch(() => {});
  }

  close(): void {
    for (const line of this.#lines.splice(0)) (clearTimeout(line.timer), line.resolve());
    this.#drop();
  }

  async #next(): Promise<void> {
    const line = this.#lines[0];
    if (!line) return;
    try {
      const ws = await this.#connect();
      if (this.#lines[0] !== line) return;
      this.#configure(ws, line.language, line.speaker);
      this.#rest = new Uint8Array();
      ws.send(JSON.stringify({ type: "text", data: { text: aloud(line.text) } }));
      ws.send('{"type":"flush"}');
      this.#watch(line);
    } catch (error) {
      this.#lost(line, error as Error);
    }
  }

  /** The connection is of no use any more. The first time, the sentence goes on over a new one, where it broke off. */
  #lost(line: Line, error: Error): void {
    if (this.#lines[0] !== line) return;
    clearTimeout(line.timer);
    this.#drop();
    if (line.again) return this.#finish(line, error);
    line.again = true;
    line.skip = line.given;
    void this.#next();
  }

  #watch(line: Line): void {
    clearTimeout(line.timer);
    line.timer = setTimeout(() => this.#lost(line, new SarvamError("Sarvam's voice stopped responding. The internet connection may be poor.", 0)), line.again ? SILENCE_TIMEOUT_MS : STALL_MS);
  }

  #finish(line: Line, error?: Error): void {
    clearTimeout(line.timer);
    if (this.#lines[0] !== line) return;
    this.#lines.shift();
    if (error) line.reject(error);
    else line.resolve();
    void this.#next();
  }

  #drop(): void {
    clearInterval(this.#ping);
    const ws = this.#ws;
    this.#ws = null;
    this.#ready = null;
    ws?.close();
  }

  #connect(): Promise<WebSocket> {
    if (this.#ready) return this.#ready;
    const ready = this.#open();
    this.#ready = ready;
    ready.catch(() => {
      if (this.#ready === ready) this.#ready = null;
    });
    return ready;
  }

  async #open(): Promise<WebSocket> {
    const ws = openSocket(URL_BASE, this.#options.key);
    this.#ws = ws;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => (reject(new SarvamError("Can't reach Sarvam. Check the internet connection.", 0)), ws.close()), 8000);
      ws.onopen = () => (clearTimeout(timer), resolve());
      ws.onerror = () => (clearTimeout(timer), reject(new SarvamError("Sarvam's voice did not connect. Check the API key and the internet connection.", 0)));
      ws.onclose = () => {
        if (this.#ws !== ws) return;
        this.#drop();
        const line = this.#lines[0];
        if (line?.timer) this.#lost(line, new SarvamError("The voice connection closed.", 0));
      };
    });
    ws.onmessage = (event) => {
      if (this.#ws === ws) this.#receive(JSON.parse(String(event.data)) as Message);
    };
    this.#set = "";
    this.#configure(ws, this.#options.language);
    let last = Date.now();
    this.#ping = setInterval(() => {
      const slept = Date.now() - last > KEEP_ALIVE_MS * 2;
      last = Date.now();
      // After the computer sleeps the connection is dead, but nothing says so.
      if (slept) this.#drop();
      else if (ws.readyState === WebSocket.OPEN) ws.send('{"type":"ping"}');
    }, KEEP_ALIVE_MS);
    return ws;
  }

  /** The voice and the language can change between two sentences on the same connection. */
  #configure(ws: WebSocket, language: string, speaker = this.#options.speaker): void {
    const { pace } = this.#options;
    const data = { language_code: language, speaker, output_audio_codec: "mp3", output_audio_bitrate: "64k", speech_sample_rate: String(VOICE_RATE), min_buffer_size: 30, ...(pace && { pace }) };
    const config = JSON.stringify({ type: "config", data });
    if (config === this.#set) return;
    this.#set = config;
    ws.send(config);
  }

  #receive(message: Message): void {
    const line = this.#lines[0];
    if (!line) return;
    if (message.type === "audio" && message.data.audio) {
      this.#watch(line);
      const { whole, rest } = frames(Buffer.concat([this.#rest, Buffer.from(message.data.audio, "base64")]));
      this.#rest = rest;
      const fresh = whole.slice(line.skip);
      line.skip = Math.max(0, line.skip - whole.length);
      if (!fresh.length) return;
      line.given += fresh.length;
      line.audio(Buffer.concat(fresh), fresh.length * FRAME_S);
    } else if (message.type === "event") this.#finish(line);
    else if (message.type === "error") this.#finish(line, new SarvamError(message.data.code && message.data.code !== 422 ? problem(message.data.code) : `Sarvam's voice: ${message.data.message}`, message.data.code ?? 0));
  }
}
