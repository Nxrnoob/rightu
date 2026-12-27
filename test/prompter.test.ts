// The teleprompter must follow the voice: never ahead of it, never backwards.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { charsSaid } from "../src/widget/prompter.ts";
import { Speaker, Spoken } from "../src/widget/sound.ts";

const line = (id: number, text = "x".repeat(40)) => ({ id, text }); // 40 characters: taken to be 2 s.
const said = (spoken: Spoken, now: number) => spoken.lines(now).map((one) => Math.round(one.said * 100) / 100);

test("a sentence still arriving is never taken to be shorter than its text", () => {
  const spoken = new Spoken();
  spoken.add(line(1), 0, 0.5, 0);
  assert.deepEqual(said(spoken, 0.5), [0.25]);
  assert.deepEqual(said(spoken, 0.9), [0.25], "waiting for more");
  spoken.add(line(1), 1, 0.5, 0.9); // Late, after a gap.
  assert.deepEqual(said(spoken, 1.25), [0.38]);
  spoken.add(line(1), 1.5, 3, 1.3); // Much longer than guessed.
  assert.deepEqual(said(spoken, 1.6), [0.38], "never backwards");
  assert.deepEqual(said(spoken, 4.4), [0.98]);
  assert.deepEqual(said(spoken, 4.5), [0.99], "more may come");
  assert.deepEqual(said(spoken, 6.1), [1]);
});

test("the next sentence means the one before is complete", () => {
  const spoken = new Spoken();
  spoken.add(line(1), 0, 1, 0);
  spoken.add(line(2), 1, 1, 0.1);
  assert.deepEqual(said(spoken, 0.5), [0.5, 0]);
  assert.deepEqual(said(spoken, 1.5), [1, 0.25]);
});

test("the text waits while the voice does, and learns how fast the voice is", () => {
  const spoken = new Spoken();
  // 0.5 s of speech, a pause of 1 s, and 0.5 s of speech.
  const levels = Array.from({ length: 80 }, (_, i) => (i < 20 || i >= 60 ? 0.3 : 0.001));
  spoken.add(line(1), 0, 2, 0, levels);
  spoken.end(1);
  assert.deepEqual([0.5, 1, 1.5, 1.75].map((now) => said(spoken, now)[0]), [0.5, 0.5, 0.5, 0.75]);
  const fast = new Spoken();
  fast.add(line(1, "x".repeat(60)), 0, 2, 0); // 30 characters a second.
  fast.add(line(2, "x".repeat(60)), 2, 0.5, 1);
  assert.deepEqual(said(fast, 2.5), [1, 0.25], "the rest of the second sentence is still on its way");
});

test("hushed, the lines stay as they were, and the next speech starts a new list", () => {
  const spoken = new Spoken();
  spoken.add(line(1), 0, 2, 0);
  spoken.stop(1);
  spoken.stop(5);
  assert.deepEqual(said(spoken, 9), [0.5]);
  spoken.add(line(2), 9, 1, 9);
  assert.deepEqual(said(spoken, 9), [0]);
});

test("speech long after the last one starts a new list", () => {
  const spoken = new Spoken();
  spoken.add(line(1), 0, 1, 0);
  spoken.add(line(2), 2, 1, 1.9); // A short gap is the same speech.
  assert.equal(spoken.lines(2).length, 2);
  spoken.add(line(3), 20, 1, 20);
  assert.equal(spoken.lines(20).length, 1);
});

/** Sound whose clock is moved by hand. */
function audio(t: TestContext) {
  const clock = { currentTime: 0, outputLatency: 0, starts: [] as number[] };
  const before = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
  const value = class {
    state = "running";
    destination = {};
    get currentTime() { return clock.currentTime; }
    get outputLatency() { return clock.outputLatency; }
    createBuffer = (_: number, length: number, rate: number) => {
      const data = new Float32Array(length);
      return { duration: length / rate, getChannelData: () => data };
    };
    createBufferSource = () => ({ connect: () => {}, start: (at: number) => void clock.starts.push(at), stop: () => {}, buffer: null, onended: null });
    suspend = async () => {};
    resume = async () => {};
  };
  Object.defineProperty(globalThis, "AudioContext", { value, configurable: true });
  t.after(() => (before ? Object.defineProperty(globalThis, "AudioContext", before) : delete (globalThis as Record<string, unknown>)["AudioContext"]));
  return clock;
}
const sound = (seconds: number, loud: number) => new Uint8Array(new Int16Array(24_000 * seconds).fill(loud * 32767).buffer);

const speech = (seconds: number) => new Float32Array(Math.round(24_000 * seconds)).fill(0.2);

test("the speaker: a chime has no line, holding stands still, hushing freezes", (t) => {
  const clock = audio(t);
  const speaker = new Speaker();
  assert.deepEqual([speaker.lines, speaker.playing, speaker.level], [[], false, 0]);
  speaker.play(sound(1, 0.5));
  assert.deepEqual([speaker.lines, speaker.playing], [[], true]);
  clock.currentTime = 0.5;
  assert.ok(Math.abs(speaker.level - 0.5) < 0.01);
  clock.currentTime = 5;
  assert.deepEqual([speaker.playing, speaker.level], [false, 0]);
  speaker.queue(speech(2), line(1));
  clock.currentTime = 6.2; // It starts a little later than it arrives.
  speaker.hold(true);
  assert.deepEqual([speaker.lines[0]!.said.toFixed(2), speaker.playing, speaker.level], ["0.50", false, 0]);
  speaker.hush();
  clock.currentTime = 30;
  assert.deepEqual([speaker.lines[0]!.said.toFixed(2), speaker.playing, speaker.level], ["0.50", false, 0]);
  speaker.play(sound(1, 0.2)); // A chime keeps the text.
  assert.equal(speaker.lines.length, 1);
});

test("sound that comes too late makes one longer pause, not many short ones", (t) => {
  const clock = audio(t);
  const gaps: number[] = [];
  const speaker = new Speaker();
  speaker.onSpeech = (_left, gap) => gap && gaps.push(Math.round(gap));
  const say = (from: number, id: number, first: boolean, every: number, count = 12) => {
    for (let i = 0; i < count; i++) {
      clock.currentTime = from + i * every;
      speaker.queue(speech(0.5), { ...line(id), first });
    }
  };
  say(0, 1, true, 0.5 * 0.9);
  assert.deepEqual(gaps, [], "fast enough");
  say(100, 2, true, 0.7);
  assert.ok(gaps.length > 0 && gaps.length <= 3, `${gaps.length} pauses for 12 pieces that all came late`);
  const before = gaps.length;
  clock.starts.length = 0;
  say(200, 3, true, 0.7, 5);
  assert.equal(gaps.length, before, "it has learned to wait");
  clock.currentTime = 300;
  speaker.queue(speech(0.5), { ...line(4), first: true });
  assert.equal(gaps.length, before, "a new reply is not a late one");
  clock.currentTime = 306;
  speaker.queue(speech(0.5), { ...line(5), first: false });
  assert.equal(gaps.length, before + 1, "the next sentence of a reply can be late");
});

test("the silence before the first word is left out, and hushing forgets", (t) => {
  const clock = audio(t);
  const speaker = new Speaker();
  let left = 0;
  speaker.onSpeech = (ms) => (left = ms);
  speaker.queue(new Float32Array(24_000), { ...line(1), first: true });
  assert.equal(left, 0);
  const late = new Float32Array(24_000);
  late.fill(0.3, 12_000);
  speaker.queue(late, { ...line(1), first: true });
  assert.equal(Math.round(left), 200 + 520);
  speaker.hush();
  clock.currentTime = 3;
  speaker.queue(speech(1), { ...line(2), first: true });
  assert.equal(Math.round(left), 1200);
});

test("how far into the full text the voice is", () => {
  const full = "First one.  Second one. Third.";
  assert.equal(charsSaid(full, []), 0);
  assert.equal(charsSaid(full, [{ text: "First one.", said: 0.5 }]), 5);
  assert.equal(charsSaid(full, [{ text: "First one.", said: 1 }, { text: "Second one.", said: 0 }]), "First one.".length, "the sound of the next sentence is here, but it has not begun");
  assert.equal(charsSaid(full, [{ text: "Second  one.", said: 1 }]), full.indexOf("Third") - 1);
  assert.equal(charsSaid(full, [{ text: "Third.", said: 1 }]), full.length);
  assert.equal(charsSaid(full, [{ text: "An older sentence.", said: 1 }]), 0);
});
