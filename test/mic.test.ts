// The microphone must never stay open when it should be off, whatever happens at the same time.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Mic } from "../src/widget/sound.ts";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A computer with one microphone at a time. `wait` holds back the next answers. */
function computer(t: TestContext) {
  const state = { device: "one", missing: false, broken: false, flushes: true, openMs: 0, listMs: 0, streams: [] as { live: boolean; end(): void }[], change: () => {} };
  const globals: Record<string, unknown> = {
    navigator: {
      mediaDevices: {
        addEventListener: (_name: string, act: () => void) => (state.change = act),
        enumerateDevices: async () => (await sleep(state.listMs), [{ kind: "audioinput", deviceId: "default", groupId: state.device, label: state.device }]),
        getUserMedia: async () => {
          const missing = state.missing;
          await sleep(state.openMs);
          if (missing) throw new DOMException("gone", "NotFoundError");
          const track = { onended: () => {}, stop: () => (one.live = false) };
          const one = { live: true, end: () => ((one.live = false), track.onended()) };
          state.streams.push(one);
          return { getTracks: () => [track], getAudioTracks: () => [track] };
        },
      },
    },
    AudioContext: class {
      audioWorklet = { addModule: async () => { if (state.broken) throw new Error("broken"); } };
      createMediaStreamSource = () => ({ connect: () => {} });
      close = async () => {};
    },
    AudioWorkletNode: class {
      port = { onmessage: (_event: unknown) => {}, postMessage: () => void (state.flushes && setTimeout(() => this.port.onmessage({ data: "flushed" }))) };
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => (before ? Object.defineProperty(globalThis, name, before) : delete (globalThis as Record<string, unknown>)[name]));
  }
  const log: string[] = [];
  const mic = new Mic(() => {}, () => log.push("done"), (error) => log.push(error ? error.name : "back"));
  return { state, mic, log, live: () => state.streams.filter((one) => one.live).length };
}

test("the next microphone is opened, and only one stays open", async (t) => {
  const { state, mic, log, live } = computer(t);
  await mic.stayOpen(true);
  state.device = "two";
  state.change();
  await sleep(550);
  assert.deepEqual([state.streams.length, live(), log], [2, 1, ["back"]]);
  await mic.stayOpen(false);
  await sleep(10);
  assert.equal(live(), 0);
});

test("turned off while it changes, it stays off", async (t) => {
  const { state, mic, live } = computer(t);
  await mic.stayOpen(true);
  Object.assign(state, { device: "two", listMs: 60 });
  state.change();
  await sleep(530); // It is asking which microphone there is.
  await mic.stayOpen(false);
  await sleep(150);
  assert.equal(live(), 0);
  state.listMs = 0;
  await mic.stayOpen(true);
  Object.assign(state, { device: "three", openMs: 60 });
  state.change();
  await sleep(530); // It is opening the new one.
  await mic.stayOpen(false);
  await sleep(150);
  assert.equal(live(), 0);
});

test("one that ends while the list changes is replaced once", async (t) => {
  const { state, mic, live } = computer(t);
  await mic.stayOpen(true);
  Object.assign(state, { device: "two", openMs: 30, listMs: 20 });
  state.change();
  await sleep(505);
  state.streams[0]!.end();
  await sleep(300);
  assert.equal(live(), 1);
  await mic.stayOpen(false);
  await sleep(10);
  assert.equal(live(), 0);
});

test("a first try that fails does not lose the one that worked", async (t) => {
  const { state, mic, live } = computer(t);
  Object.assign(state, { missing: true, openMs: 560 });
  const first = mic.stayOpen(true).catch(() => {});
  state.change();
  await sleep(100);
  state.missing = false;
  await first;
  await sleep(700);
  assert.equal(live(), 1);
  await mic.stayOpen(false);
  await sleep(10);
  assert.equal(live(), 0);
});

test("when something breaks after opening, the microphone is closed", async (t) => {
  const { state, mic, live } = computer(t);
  state.broken = true;
  await assert.rejects(mic.stayOpen(true));
  assert.equal(live(), 0);
});

test("a sentence always ends, also when its microphone is closed or gone", async (t) => {
  const { state, mic, log } = computer(t);
  await mic.start();
  state.flushes = false; // The closed one never answers.
  await mic.stop();
  await sleep(250);
  assert.deepEqual(log, ["done"]);
  await mic.start();
  state.missing = true;
  state.streams[0]!.end();
  await sleep(20);
  assert.deepEqual(log, ["done", "NotFoundError", "done"]);
  await mic.stayOpen(false);
});

test("turned off in the middle of a sentence, it is not kept ready afterwards", async (t) => {
  const { mic, log, live } = computer(t);
  await mic.start();
  const stopping = mic.stop();
  await mic.stayOpen(false);
  await stopping;
  await sleep(20);
  assert.deepEqual([log, live()], [["done"], 0]);
  await mic.start();
  await mic.stop();
  await sleep(20);
  assert.equal(live(), 1, "after a normal sentence it stays ready");
  await mic.stayOpen(false);
  await sleep(5);
  assert.equal(live(), 0);
});

test("the end of one recording doesn't end the next", async (t) => {
  const { mic, log } = computer(t);
  await mic.start();
  const stopping = mic.stop();
  await sleep(20);
  await mic.start();
  await stopping;
  await sleep(400);
  assert.deepEqual(log, [], "the second recording was ended");
  await mic.stop();
  await sleep(50);
  assert.deepEqual(log, ["done"]);
  await mic.stayOpen(false);
});
