import assert from "node:assert/strict";
import { test } from "node:test";
import { OpenMic } from "../src/core/openmic.ts";

const PIECE = 1600; // 100 ms
/** Noise at a given loudness, or a buzzing tone that rises and falls like speech. */
function sound(ms: number, loudness: number, speech = false): Uint8Array[] {
  const pieces: Uint8Array[] = [];
  let seed = 7;
  for (let at = 0; at < ms; at += 100) {
    const samples = new Int16Array(PIECE);
    for (let i = 0; i < PIECE; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const t = (at * 16 + i) / 16000;
      const wave = speech ? Math.sin(2 * Math.PI * 160 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)) * 1.4 : (seed / 0x3fffffff - 1) * 1.7;
      samples[i] = Math.max(-1, Math.min(1, wave * loudness)) * 32767;
    }
    pieces.push(new Uint8Array(samples.buffer));
  }
  return pieces;
}

function listen() {
  const heard: number[] = [];
  let now = 0;
  const mic = new OpenMic({ start: (before) => (now = before.length), sound: () => now++, end: () => heard.push(now * 100) });
  return { mic, heard, feed: (pieces: Uint8Array[]) => pieces.forEach((piece) => mic.audio(piece)) };
}

test("a quiet room sends nothing", () => {
  const { mic, heard, feed } = listen();
  feed(sound(60_000, 0.0015));
  assert.equal(heard.length, 0);
  assert.equal(mic.talking, false);
});

test("a sentence is taken whole, with the moment before it", () => {
  const { heard, feed } = listen();
  feed([...sound(3000, 0.002), ...sound(2000, 0.08, true), ...sound(1500, 0.002)]);
  assert.equal(heard.length, 1);
  assert.ok(heard[0]! >= 2500 && heard[0]! <= 3400, `${heard[0]} ms`);
});

test("a short pause does not split a sentence, a long one does", () => {
  const { heard, feed } = listen();
  feed([...sound(2000, 0.002), ...sound(1000, 0.08, true), ...sound(400, 0.002), ...sound(1000, 0.08, true), ...sound(1200, 0.002), ...sound(800, 0.08, true), ...sound(1200, 0.002)]);
  assert.equal(heard.length, 2);
});

test("a steady fan is learned and stops counting as talk", () => {
  const { heard, feed } = listen();
  feed([...sound(2000, 0.002), ...sound(60_000, 0.02)]);
  const early = heard.length;
  feed(sound(30_000, 0.02));
  assert.equal(heard.length, early, "still reacting to the fan");
  feed([...sound(1500, 0.15, true), ...sound(1500, 0.02)]);
  assert.equal(heard.length, early + 1);
});

test("a click is not talk", () => {
  const { heard, feed } = listen();
  const click = sound(100, 0.002)[0]!;
  new Int16Array(click.buffer).fill(20000, 200, 700);
  feed([...sound(2000, 0.002), click, ...sound(2000, 0.002)]);
  assert.equal(heard.length, 0);
});
