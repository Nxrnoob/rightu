// Decides when someone is talking near the open microphone. Runs on this computer, so silence
// and steady noise are never sent anywhere.
import { MIC_RATE } from "./sarvam/ears.ts";

export interface OpenMicEvents {
  /** Talking has begun. Gets the moment before it too, so the first sound is not lost. */
  start: (before: Uint8Array[]) => void;
  sound: (pcm: Uint8Array) => void;
  end: () => void;
}

export interface OpenMicOptions {
  /** How long a pause ends a sentence. */
  pauseMs?: number;
  /** Talking is cut off after this. */
  longestMs?: number;
}

const FRAME = MIC_RATE / 50; // 20 ms
const BEFORE_MS = 400;
/** Shorter than this is a click, a cough or a key. */
const LEAST_MS = 120;
const LONGEST_MS = 45_000;
const LONG_TALK_MS = 4000;
const THINKING_MS = 500;
const QUIETEST = 0.0035;

export class OpenMic {
  #on: OpenMicEvents;
  #pause: number;
  #longest: number;
  /** The usual loudness of the room when nobody talks. */
  #room = 0.004;
  #before: Uint8Array[] = [];
  #talking = false;
  #loudMs = 0;
  #quietMs = 0;
  #lengthMs = 0;

  constructor(on: OpenMicEvents, options: OpenMicOptions = {}) {
    this.#on = on;
    this.#pause = options.pauseMs ?? 700;
    this.#longest = options.longestMs ?? LONGEST_MS;
  }

  get talking(): boolean {
    return this.#talking;
  }

  audio(pcm: Uint8Array): void {
    const samples = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.byteLength & ~1)));
    const ms = (samples.length / MIC_RATE) * 1000;
    let started = false;
    for (let at = 0; at + FRAME <= samples.length; at += FRAME) if (this.#frame(samples.subarray(at, at + FRAME))) started = true;

    if (!this.#talking) {
      this.#before.push(pcm);
      let kept = this.#before.length * ms;
      while (kept > BEFORE_MS + ms && this.#before.length > 1) (this.#before.shift(), (kept -= ms));
      if (!started) return;
      this.#talking = true;
      this.#lengthMs = 0;
      this.#on.start(this.#before.splice(0));
      return;
    }
    this.#lengthMs += ms;
    this.#on.sound(pcm);
    // Short commands are answered fast. Somebody who explains something stops to think.
    const pause = this.#lengthMs > LONG_TALK_MS ? this.#pause + THINKING_MS : this.#pause;
    if (this.#quietMs >= pause || this.#lengthMs > this.#longest) this.#finish();
  }

  /** The microphone was turned off. */
  reset(): void {
    if (this.#talking) this.#finish();
    this.#before = [];
  }

  #finish(): void {
    this.#talking = false;
    this.#loudMs = 0;
    this.#quietMs = 0;
    this.#on.end();
  }

  /** Looks at 20 ms of sound. True once talking has gone on long enough to count. */
  #frame(samples: Int16Array): boolean {
    let sum = 0;
    for (const sample of samples) sum += sample * sample;
    const loudness = Math.sqrt(sum / samples.length) / 32768;
    // Louder than the room by a clear step. Once talking, a softer voice still counts.
    const limit = Math.max(QUIETEST, this.#room * (this.#talking ? 1.8 : 3));
    const loud = loudness > limit;
    // Follows a quieter room at once, and a louder one slowly, so that talking does not raise it.
    if (loudness < this.#room) this.#room += (loudness - this.#room) * 0.2;
    else this.#room += (Math.min(loudness, this.#room * 4) - this.#room) * (loud ? 0.0008 : 0.01);
    this.#room = Math.max(this.#room, 0.0005);

    if (loud) {
      this.#loudMs += 20;
      this.#quietMs = 0;
    } else {
      this.#quietMs += 20;
      if (this.#quietMs > 100) this.#loudMs = 0;
    }
    return !this.#talking && this.#loudMs >= LEAST_MS;
  }
}
