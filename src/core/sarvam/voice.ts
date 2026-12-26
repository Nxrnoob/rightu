// Text to speech. One connection stays open. Sarvam can't cancel a sentence, so an
// interruption closes the connection and the next sentence uses a fresh one.
import { problem, SarvamError } from "./api.ts";
import { openSocket } from "./ears.ts";

const URL_BASE = "wss://api.sarvam.ai/text-to-speech/ws?model=bulbul:v4-flash&send_completion_event=true";
export const VOICE_RATE = 24_000;
const KEEP_ALIVE_MS = 20_000;
const SILENCE_TIMEOUT_MS = 8000;

interface Message {
  type: "audio" | "event" | "error";
  data: { audio?: string; message?: string; code?: number };
}

interface Line {
  text: string;
  /** Decides how numbers are read: "2" is "two" in English and "do" in Hindi. */
  language: string;
  /** Nothing was playing before this one, so its opening silence is only a delay. */
  opening: boolean;
  audio: (pcm: Buffer) => void;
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
  /** The settings the open connection has now. */
  #set = "";

  constructor(options: VoiceOptions) {
    this.#options = options;
  }

  async warm(): Promise<void> {
    await this.#connect();
  }

  /** Speaks one sentence. `audio` gets 24 kHz mono PCM as it is made. Sentences are spoken in order. */
  say(text: string, audio: (pcm: Buffer) => void, language = this.#options.language): Promise<void> {
    return new Promise((resolve, reject) => {
      this.#lines.push({ text, language, opening: this.#lines.length === 0, audio, resolve, reject });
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
      this.#configure(ws, line.language);
      ws.send(JSON.stringify({ type: "text", data: { text: line.text } }));
      ws.send('{"type":"flush"}');
      this.#watch(line);
    } catch (error) {
      this.#finish(line, error as Error);
    }
  }

  #watch(line: Line): void {
    clearTimeout(line.timer);
    line.timer = setTimeout(() => (this.#drop(), this.#finish(line, new SarvamError("Sarvam's voice stopped responding.", 0))), SILENCE_TIMEOUT_MS);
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
        if (line?.timer) this.#finish(line, new SarvamError("The voice connection closed.", 0));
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
  #configure(ws: WebSocket, language: string): void {
    const { speaker, pace } = this.#options;
    const data = { language_code: language, speaker, output_audio_codec: "linear16", speech_sample_rate: String(VOICE_RATE), min_buffer_size: 30, ...(pace && { pace }) };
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
      let pcm: Buffer = Buffer.from(message.data.audio, "base64");
      if (line.opening) {
        pcm = trimStart(pcm);
        if (!pcm.length) return;
        line.opening = false;
      }
      line.audio(pcm);
    } else if (message.type === "event") this.#finish(line);
    else if (message.type === "error") this.#finish(line, new SarvamError(message.data.code && message.data.code !== 422 ? problem(message.data.code) : `Sarvam's voice: ${message.data.message}`, message.data.code ?? 0));
  }
}

/** Drops the near silence before the first sound, keeping 20 ms so it does not start with a click. */
export function trimStart(pcm: Buffer): Buffer {
  const keep = (VOICE_RATE / 50) * 2;
  for (let i = 0; i + 1 < pcm.length; i += 2) {
    if (Math.abs(pcm.readInt16LE(i)) > 300) return pcm.subarray(Math.max(0, i - keep));
  }
  return pcm.subarray(pcm.length);
}
