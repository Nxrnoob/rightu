// The microphone and the speaker.
import { FRAME_S, frames } from "../core/mp3.ts";
import type { Line } from "../core/rightu.ts";

const MIC_RATE = 16_000;
const VOICE_RATE = 24_000;
/** People let go of the key a little early. */
const TAIL_MS = 180;
/** The mic stays ready for a while, so the next sentence loses no words. Then it is let go. */
const KEEP_MIC_MS = 45_000;

/** After "flush" the last piece comes back at once. If the microphone was closed in between, it never does. */
const FLUSH_MS = 200;

interface Connection {
  context: AudioContext;
  stream: MediaStream;
  node: AudioWorkletNode;
  /** The system's microphone at the time of opening. */
  device: string;
}

export class Mic {
  /** The one connection that counts. Whoever waits for it checks afterwards that it is still this one. */
  #open: Promise<Connection> | null = null;
  #idle: ReturnType<typeof setTimeout> | undefined;
  #flushing: ReturnType<typeof setTimeout> | undefined;
  #settle: ReturnType<typeof setTimeout> | undefined;
  #recording = false;
  /** Goes up with every recording, so the end of one can't end the next. */
  #take = 0;
  #flushed = 0;
  #always = false;
  /** Turned off while recording, so it is not kept ready afterwards. */
  #closeAfter = false;
  #sound: (pcm: Uint8Array) => void;
  #done: () => void;
  #changed: (error?: DOMException) => void;
  level = 0;

  /** `changed` is told how it went when the microphone was opened again by itself. */
  constructor(sound: (pcm: Uint8Array) => void, done: () => void, changed: (error?: DOMException) => void) {
    this.#sound = sound;
    this.#done = done;
    this.#changed = changed;
    // Headphones that connect or leave change the system's microphone, and send several of these at once.
    navigator.mediaDevices.addEventListener("devicechange", () => {
      clearTimeout(this.#settle);
      this.#settle = setTimeout(() => void this.#follow(), 500);
    });
  }

  async start(): Promise<void> {
    clearTimeout(this.#idle);
    clearTimeout(this.#flushing);
    this.#recording = true;
    this.#take++;
    this.#closeAfter = false;
    await this.#ready(() => (this.#recording = false));
  }

  /** Keeps the microphone open and passes everything on. What is speech is decided later, on this computer. */
  async stayOpen(on: boolean): Promise<void> {
    this.#always = on;
    if (on) {
      clearTimeout(this.#idle);
      await this.#ready();
    } else if (this.#recording) this.#closeAfter = true;
    else this.#release();
  }

  async stop(): Promise<void> {
    if (!this.#recording) return;
    const take = this.#take;
    await this.#open?.catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, TAIL_MS));
    // Asked for again, because another microphone can have been opened in the meantime.
    const now = await this.#open?.catch(() => null);
    if (!this.#recording || take !== this.#take) return;
    if (!now) return this.#finish();
    this.#flushed = take;
    this.#flushing = setTimeout(() => this.#finish(), FLUSH_MS);
    now.node.port.postMessage("flush");
  }

  #finish(): void {
    if (!this.#recording) return;
    clearTimeout(this.#flushing);
    this.#recording = false;
    this.level = 0;
    if (!this.#always) {
      if (this.#closeAfter) this.#release();
      else this.#idle = setTimeout(() => this.#release(), KEEP_MIC_MS);
    }
    this.#done();
  }

  async #ready(failed?: () => void): Promise<void> {
    const opening = (this.#open ??= this.#connect());
    try {
      await opening;
    } catch (error) {
      if (this.#open !== opening) return; // Closed, or another one took its place.
      this.#open = null;
      failed?.();
      throw error;
    }
  }

  /** An open microphone stays with the device it started on, also when that one is gone. So it is opened again. */
  async #follow(gone?: MediaStream): Promise<void> {
    const before = this.#open;
    const now = await before?.catch(() => null);
    const fine = gone ? now?.stream !== gone : Boolean(now) && (await systemMic()) === now?.device;
    // Looked at only now, because everything can change while the system answers.
    if (this.#open && this.#open !== before) return;
    if (!this.#recording && !this.#always) return this.#release();
    if (fine && this.#open) return;
    this.#release();
    const opening = (this.#open = this.#connect());
    try {
      await opening;
      if (this.#open === opening) this.#changed();
    } catch (error) {
      if (this.#open !== opening) return;
      this.#open = null;
      this.#changed(error as DOMException);
      this.#finish();
    }
  }

  async #connect(): Promise<Connection> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    let context: AudioContext | undefined;
    try {
      const device = await systemMic();
      context = new AudioContext({ sampleRate: MIC_RATE });
      await context.audioWorklet.addModule("recorder.js");
      const node = new AudioWorkletNode(context, "recorder", { numberOfOutputs: 0 });
      context.createMediaStreamSource(stream).connect(node);
      node.port.onmessage = (event: MessageEvent<Int16Array | "flushed">) => {
        if (event.data === "flushed") return this.#flushed === this.#take ? this.#finish() : undefined;
        if (!this.#recording && !this.#always) return;
        let peak = 0;
        for (const sample of event.data) peak = Math.max(peak, Math.abs(sample));
        this.level = peak / 32767;
        this.#sound(new Uint8Array(event.data.buffer));
      };
      for (const track of stream.getAudioTracks()) track.onended = () => void this.#follow(stream);
      return { context, stream, node, device };
    } catch (error) {
      close(stream, context);
      throw error;
    }
  }

  #release(): void {
    clearTimeout(this.#idle);
    this.#open?.then(
      ({ context, stream }) => close(stream, context),
      () => {}, // It never opened.
    );
    this.#open = null;
  }
}

function close(stream: MediaStream, context?: AudioContext): void {
  for (const track of stream.getTracks()) track.stop();
  void context?.close();
}

async function systemMic(): Promise<string> {
  const inputs = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(({ kind }) => kind === "audioinput");
  const chosen = inputs.find(({ deviceId }) => deviceId === "default") ?? inputs[0];
  return chosen ? `${chosen.groupId} ${chosen.label}` : "";
}

/** How fast speech is taken to be until a whole sentence was heard. Pauses are not counted. */
const CHARS_PER_SECOND = 20;
/** After this much silence, no more sound is expected for a sentence. */
const LINE_OVER_S = 1.5;
/** Loudness is kept for every 25 ms of sound. */
const PEAK_S = 0.025;
/** Quieter than this is silence. */
const SILENT = 0.01;

interface Sentence {
  id: number;
  text: string;
  /** `levels` is how loud each bit of it is. Without them, all of it counts as speech. */
  pieces: { start: number; end: number; levels: number[] }[];
  said: number;
  /** All of its sound is here. */
  whole: boolean;
}

/** How much of each sentence has been heard. All times are seconds on the audio clock. */
export class Spoken {
  #lines: Sentence[] = [];
  #stopped = false;
  #speed = CHARS_PER_SECOND;

  add(line: Line, start: number, duration: number, now: number, levels: number[] = []): void {
    let found = this.#stopped ? undefined : this.#lines.find(({ id }) => id === line.id);
    if (!found) {
      const end = this.#lines.at(-1)?.pieces.at(-1)?.end ?? 0;
      if (this.#stopped || now > end + LINE_OVER_S) this.#lines = [];
      this.#stopped = false;
      const before = this.#lines.at(-1);
      if (before) this.#complete(before);
      this.#lines.push((found = { id: line.id, text: line.text, pieces: [], said: 0, whole: false }));
    }
    found.pieces.push({ start, end: start + duration, levels });
  }

  /** The last sound of this sentence was added. */
  end(id: number): void {
    const line = this.#lines.find((one) => one.id === id);
    if (line) this.#complete(line);
  }

  lines(now: number): { text: string; said: number }[] {
    if (!this.#stopped) this.#count(now);
    return this.#lines.map(({ text, said }) => ({ text, said }));
  }

  /** Nothing more becomes said. The text stays. */
  stop(now: number): void {
    if (!this.#stopped) this.#count(now);
    this.#stopped = true;
  }

  /** Now it is known how fast this voice speaks. */
  #complete(line: Sentence): void {
    if (line.whole) return;
    line.whole = true;
    const seconds = line.pieces.reduce((sum, piece) => sum + spoken(piece, Infinity), 0);
    if (seconds > 1) this.#speed = Math.min(40, Math.max(8, line.text.length / seconds));
  }

  #count(now: number): void {
    for (const line of this.#lines) {
      const end = line.pieces.at(-1)!.end;
      if (now >= end + LINE_OVER_S) this.#complete(line);
      let total = 0;
      let heard = 0;
      for (const piece of line.pieces) {
        total += spoken(piece, Infinity);
        heard += spoken(piece, now);
      }
      let said = heard / Math.max(line.whole ? total : Math.max(total, line.text.length / this.#speed), 0.001);
      if (line.whole && now >= end) said = 1;
      else said = Math.min(said, 0.99);
      line.said = Math.max(line.said, said);
    }
  }
}

/** The seconds of a piece until `now` in which somebody speaks. */
function spoken({ start, end, levels }: Sentence["pieces"][number], now: number): number {
  const until = Math.min(now, end) - start;
  if (until <= 0 || !levels.length) return Math.max(0, until);
  let seconds = 0;
  for (let i = 0; i < levels.length && i * PEAK_S < until; i++) if (levels[i]! > SILENT) seconds += Math.min(PEAK_S, until - i * PEAK_S);
  return seconds;
}

/** Turns MP3 into sound, in order. It keeps what one piece needs from the one before, so there is no click between them. */
class Decoder {
  #decoder: AudioDecoder | null = null;
  #pieces: { line: Line; left: number; parts: Float32Array[] }[] = [];
  #time = 0;
  #done: (samples: Float32Array, line: Line) => void;
  #ended: (id: number) => void;
  /** Sentences that end once their last piece is decoded. */
  #ending = new Set<number>();

  constructor(done: (samples: Float32Array, line: Line) => void, ended: (id: number) => void) {
    this.#done = done;
    this.#ended = ended;
  }

  end(id: number): void {
    if (this.#pieces.some(({ line }) => line.id === id)) this.#ending.add(id);
    else this.#ended(id);
  }

  add(mp3: Uint8Array, line: Line): void {
    const { whole } = frames(mp3);
    if (!whole.length) return;
    if (!this.#decoder) {
      const decoder = (this.#decoder = new AudioDecoder({
        output: (sound) => {
          if (this.#decoder === decoder) this.#take(sound);
          sound.close();
        },
        // Damaged sound. What comes next gets a new decoder.
        error: () => this.#decoder === decoder && this.clear(),
      }));
      decoder.configure({ codec: "mp3", sampleRate: VOICE_RATE, numberOfChannels: 1 });
    }
    this.#pieces.push({ line, left: whole.length, parts: [] });
    for (const data of whole) this.#decoder.decode(new EncodedAudioChunk({ type: "key", timestamp: (this.#time += FRAME_S * 1e6), data: data.slice() }));
  }

  clear(): void {
    const decoder = this.#decoder;
    this.#decoder = null;
    this.#pieces = [];
    this.#ending.clear();
    if (decoder && decoder.state !== "closed") decoder.close();
  }

  /** One frame in, one frame out. A piece is passed on when it is complete. */
  #take(sound: AudioData): void {
    const piece = this.#pieces[0];
    if (!piece) return;
    const part = new Float32Array(sound.numberOfFrames);
    sound.copyTo(part, { planeIndex: 0, format: "f32-planar" });
    piece.parts.push(part);
    if (--piece.left) return;
    this.#pieces.shift();
    const samples = new Float32Array(piece.parts.reduce((sum, { length }) => sum + length, 0));
    let at = 0;
    for (const one of piece.parts) (samples.set(one, at), (at += one.length));
    this.#done(samples, piece.line);
    const { id } = piece.line;
    if (this.#ending.has(id) && !this.#pieces.some(({ line }) => line.id === id)) (this.#ending.delete(id), this.#ended(id));
  }
}

/** Speech starts this much after its first sound is there, so that a piece can come late without a gap. */
const HEAD_START_S = 0.2;
const MOST_HEAD_START_S = 3;

export class Speaker {
  /** Called when speech was added: how much is left to play, and how long it had been silent in the middle. In ms. */
  onSpeech: (left: number, gap: number) => void = () => {};
  #context: AudioContext | null = null;
  #decoder = new Decoder((samples, line) => this.queue(samples, line), (id) => this.#spoken.end(id));
  #next = 0;
  #held = false;
  #playing = new Set<AudioBufferSourceNode>();
  #spoken = new Spoken();
  #peaks: { start: number; levels: number[] }[] = [];
  #headStart = HEAD_START_S;
  /** The sentence that was added to last, and whether its speech ran out of sound. */
  #last: Line | null = null;
  #ranOut = false;

  /** Speech is MP3 and has a line. A chime is plain sound. */
  play(sound: Uint8Array, line?: Line): void {
    if (line) return this.#decoder.add(sound, line);
    const plain = new Int16Array(sound.slice().buffer, 0, sound.byteLength >> 1);
    this.queue(Float32Array.from(plain, (sample) => sample / 32768));
  }

  /** All sound of this sentence has come. */
  end(id: number): void {
    this.#decoder.end(id);
  }

  queue(samples: Float32Array, line?: Line): void {
    const context = (this.#context ??= new AudioContext({ sampleRate: VOICE_RATE, latencyHint: "balanced" }));
    if (context.state === "suspended" && !this.#held) void context.resume();
    const now = context.currentTime;
    let gap = 0;
    if (this.#next <= now) {
      const silent = now - this.#next;
      if (line && this.#last && (line.id === this.#last.id || (!line.first && line.id === this.#last.id + 1))) {
        // The rest came too late. One longer wait is better than many short ones.
        gap = silent;
        this.#headStart = Math.min(MOST_HEAD_START_S, Math.max(this.#headStart * 2, gap));
        this.#ranOut = true;
      } else if (line) {
        // The silence before the first word is only a delay.
        const first = samples.findIndex((sample) => Math.abs(sample) > SILENT);
        if (first < 0) return;
        samples = samples.subarray(Math.max(0, first - VOICE_RATE / 50));
        if (!this.#ranOut) this.#headStart = Math.max(HEAD_START_S, this.#headStart * 0.7);
        this.#ranOut = false;
      }
      this.#next = now + (line ? this.#headStart : 0.02);
    }
    if (!samples.length) return;
    const buffer = context.createBuffer(1, samples.length, VOICE_RATE);
    buffer.getChannelData(0).set(samples);
    const levels: number[] = [];
    samples.forEach((sample, i) => {
      const at = Math.floor(i / (VOICE_RATE * PEAK_S));
      levels[at] = Math.max(levels[at] ?? 0, Math.abs(sample));
    });
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start(this.#next);
    if (line) this.#spoken.add(line, this.#next, buffer.duration, now, levels);
    this.#peaks = this.#peaks.filter(({ start, levels }) => start + levels.length * PEAK_S > this.#now());
    this.#peaks.push({ start: this.#next, levels });
    this.#next += buffer.duration;
    this.#playing.add(source);
    source.onended = () => this.#playing.delete(source);
    if (!line) return;
    this.#last = line;
    this.onSpeech((this.#next - now) * 1000, gap * 1000);
  }

  /** Time stands still in a suspended context, so everything carries on exactly where it was. */
  hold(on: boolean): void {
    this.#held = on;
    if (on) void this.#context?.suspend();
    else void this.#context?.resume();
  }

  /** The sentences of what is being said, or was said last, and how much of each has been heard (0 to 1). */
  get lines(): { text: string; said: number }[] {
    return this.#spoken.lines(this.#now());
  }

  get playing(): boolean {
    return !this.#held && this.#context !== null && this.#context.currentTime < this.#next;
  }

  /** How loud it is right now, from 0 to 1. */
  get level(): number {
    if (this.#held) return 0;
    const now = this.#now();
    for (const { start, levels } of this.#peaks) {
      const level = now >= start ? levels[Math.floor((now - start) / PEAK_S)] : undefined;
      if (level !== undefined) return Math.min(1, level);
    }
    return 0;
  }

  /** The time of the sound that is audible, which is a little behind the sound being handed over. */
  #now(): number {
    return this.#context ? this.#context.currentTime - (this.#context.outputLatency || 0) : 0;
  }

  hush(): void {
    this.#decoder.clear();
    this.#last = null;
    this.#spoken.stop(this.#now()); // Before the clock runs again.
    this.#peaks = [];
    if (this.#held) this.hold(false);
    for (const source of this.#playing) source.stop();
    this.#playing.clear();
    this.#next = 0;
  }
}
