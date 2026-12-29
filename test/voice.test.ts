// Speech over a poor connection: nothing is lost, nothing is said twice, and it doesn't stutter.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { FRAME_S, frames } from "../src/core/mp3.ts";
import { Voice } from "../src/core/sarvam/voice.ts";

/** A frame of 64 kbit/s, marked so that it can be told apart. */
const frame = (mark: number) => Uint8Array.from({ length: 192 }, (_, i) => [0xff, 0xf3, 0x84, 0xc0][i] ?? mark);
const marks = (mp3: Uint8Array) => frames(mp3).whole.map((one) => one[10]);
const join = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));

test("frames are found after a title, and one that is cut in two is kept for later", () => {
  const all = join(new TextEncoder().encode("ID3 a title"), frame(1), frame(2));
  const { whole, rest } = frames(all.subarray(0, -50));
  assert.deepEqual([whole.length, rest.length], [1, 142]);
  assert.deepEqual(marks(join(rest, all.subarray(-50))), [2]);
  assert.deepEqual(frames(new Uint8Array(500)).whole, []);
});

/** Sarvam's side, played by hand. */
function sarvam(t: TestContext) {
  const opened: Fake[] = [];
  class Fake {
    static OPEN = 1;
    readyState = 1;
    sent: { type: string; data?: Record<string, unknown> }[] = [];
    onopen?: () => void;
    onclose?: () => void;
    onmessage?: (event: { data: string }) => void;
    constructor() {
      opened.push(this);
      queueMicrotask(() => this.onopen?.());
    }
    send = (text: string) => void this.sent.push(JSON.parse(text));
    close = () => void queueMicrotask(() => this.onclose?.());
    sound = (bytes: Uint8Array) => this.onmessage?.({ data: JSON.stringify({ type: "audio", data: { audio: Buffer.from(bytes).toString("base64") } }) });
    end = () => this.onmessage?.({ data: '{"type":"event","data":{}}' });
    texts = () => this.sent.filter(({ type }) => type === "text").map(({ data }) => data!["text"]);
  }
  const before = globalThis.WebSocket;
  globalThis.WebSocket = Fake as unknown as typeof WebSocket;
  t.after(() => (globalThis.WebSocket = before));
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const voice = new Voice({ key: "k", speaker: "s", language: "en-IN" });
  t.after(() => voice.close());
  return { opened, voice };
}
const soon = () => new Promise((resolve) => setImmediate(resolve));

test("speech is asked for as MP3, and comes in whole frames with its length", async (t) => {
  const { opened, voice } = sarvam(t);
  const got: [marks: (number | undefined)[], seconds: number][] = [];
  const said = voice.say("Hello.", (mp3, seconds) => got.push([marks(mp3), seconds]));
  await soon();
  const [ws] = opened;
  assert.equal(ws!.sent[0]!.data!["output_audio_codec"], "mp3");
  const all = join(frame(1), frame(2), frame(3));
  ws!.sound(all.subarray(0, 250));
  ws!.sound(all.subarray(250));
  ws!.end();
  await said;
  assert.deepEqual(got, [[[1], FRAME_S], [[2, 3], 2 * FRAME_S]]);
});

test("when the sound stops coming, the sentence goes on over a new connection where it broke off", async (t) => {
  const { opened, voice } = sarvam(t);
  const got: (number | undefined)[] = [];
  const said = voice.say("One.", (mp3) => got.push(...marks(mp3)));
  const next = voice.say("Two.", (mp3) => got.push(...marks(mp3)));
  await soon();
  opened[0]!.sound(join(frame(1), frame(2)));
  t.mock.timers.tick(5001);
  await soon();
  assert.equal(opened.length, 2);
  opened[0]!.sound(frame(99)); // Too late: nobody listens to the old one.
  opened[1]!.sound(frame(1));
  opened[1]!.sound(join(frame(2), frame(3)));
  opened[1]!.end();
  await said;
  await soon();
  opened[1]!.sound(frame(4));
  opened[1]!.end();
  await next;
  assert.deepEqual(got, [1, 2, 3, 4]);
  assert.deepEqual(opened.map((one) => one.texts()), [["One."], ["One.", "Two."]]);
});

test("a connection that closes is tried once more, and then it is said", async (t) => {
  const { opened, voice } = sarvam(t);
  const said = voice.say("One.", () => {});
  said.catch(() => {});
  await soon();
  opened[0]!.close();
  await soon();
  opened[1]!.close();
  await assert.rejects(said, /voice connection closed/);
});

test("hushed while it tries again, it stays quiet", async (t) => {
  const { opened, voice } = sarvam(t);
  let sounds = 0;
  const said = voice.say("One.", () => sounds++);
  await soon();
  t.mock.timers.tick(5001);
  voice.hush();
  await said;
  await soon();
  assert.deepEqual([sounds, opened.at(-1)!.texts()], [0, []]);
});

test("the name is said so that its end can be heard", async (t) => {
  const { opened, voice } = sarvam(t);
  void voice.say("I'm Rightu, and rightu.ts is ready. That's all right.", () => {});
  await soon();
  assert.deepEqual(opened[0]!.texts(), ["I'm Rightuhh, and Rightuhh.ts is ready. That's all right."]);
});
