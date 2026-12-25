// Small Sarvam client used by the tests: speech in, speech out, decisions and replies.
import { existsSync } from "node:fs";
import { performance } from "node:perf_hooks";

const root = new URL("..", import.meta.url);
if (existsSync(new URL(".env", root))) process.loadEnvFile(new URL(".env", root));
const KEY = process.env.SARVAM_API_KEY ?? process.env.sarvam_key;
if (!KEY) throw new Error("Set SARVAM_API_KEY in .env");

const HTTP = "https://api.sarvam.ai";
const WS = "wss://api.sarvam.ai";
const headers = { "api-subscription-key": KEY };
export const RATE = 16000;

export const now = () => performance.now();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms, name) =>
  Promise.race([p, sleep(ms).then(() => Promise.reject(new Error(`${name} timed out`)))]);

function open(path) {
  const t0 = now();
  const ws = new WebSocket(WS + path, { headers });
  const queue = [];
  const waiting = [];
  const give = (m) => {
    const i = waiting.findIndex((w) => w.test(m));
    if (i >= 0) waiting.splice(i, 1)[0].resolve(m);
    else queue.push(m);
  };
  ws.onmessage = (e) => give({ ...JSON.parse(e.data), at: now() });
  const failed = new Promise((_, reject) => {
    ws.onerror = (e) => reject(new Error(`socket error: ${e.message ?? "unknown"}`));
    ws.onclose = (e) => reject(new Error(`socket closed: ${e.code} ${e.reason}`));
  });
  failed.catch(() => {});
  return {
    ready: withTimeout(Promise.race([new Promise((r) => (ws.onopen = () => r(now() - t0))), failed]), 10000, "connect"),
    send: (m) => ws.send(JSON.stringify(m)),
    next(test, name) {
      const i = queue.findIndex(test);
      if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
      return withTimeout(Promise.race([new Promise((resolve) => waiting.push({ test, resolve })), failed]), 15000, name);
    },
    close: () => ws.close(),
  };
}

export async function openVoice(speaker) {
  const s = open("/text-to-speech/ws?model=bulbul:v4-flash&send_completion_event=true");
  s.connectMs = await s.ready;
  s.send({
    type: "config",
    data: { language_code: "hi-IN", speaker, output_audio_codec: "linear16", speech_sample_rate: String(RATE) },
  });
  return s;
}

export async function speak(s, text) {
  const t0 = now();
  s.send({ type: "text", data: { text } });
  s.send({ type: "flush" });
  const chunks = [];
  let first;
  for (;;) {
    const m = await s.next((x) => ["audio", "event", "error"].includes(x.type), "voice");
    if (m.type === "error") throw new Error(`voice: ${JSON.stringify(m.data)}`);
    if (m.type === "event") break;
    first ??= m.at;
    chunks.push(Buffer.from(m.data.audio, "base64"));
  }
  return { first, firstMs: first - t0, pcm: Buffer.concat(chunks) };
}

export async function openEars(language, keyterms) {
  const q = new URLSearchParams({
    model: "saaras:v4", language_code: language, mode: "codemix", stream_type: "fast",
    endpointing: "manual", encoding: "linear16", sample_rate: String(RATE),
  });
  if (keyterms) q.set("keyterms", JSON.stringify(keyterms));
  const s = open(`/speech-to-text-realtime/ws?${q}`);
  s.connectMs = await s.ready;
  const m = await s.next((x) => ["session.begin", "error"].includes(x.event), "session");
  if (m.event === "error") throw new Error(`speech: ${m.code} ${m.message}`);
  return s;
}

// Sends audio at the speed a microphone would, then releases the button.
export async function listen(s, pcm) {
  const step = (RATE * 2) / 10;
  s.send({ event: "speech_start" });
  const t0 = now();
  for (let i = 0, n = 0; i < pcm.length; i += step, n++) {
    s.send({ event: "audio_input", audio: pcm.subarray(i, i + step).toString("base64") });
    await sleep(Math.max(0, t0 + (n + 1) * 100 - now()));
  }
  const released = now();
  s.send({ event: "speech_end" });
  const m = await s.next((x) => x.event === "transcript.final" || (x.event === "error" && x.is_fatal), "transcript");
  if (m.event === "error") throw new Error(`speech: ${m.code} ${m.message}`);
  return { text: m.text, language: m.language, released, at: m.at };
}

// Asks Prism typed questions about one input.
export async function prism(state, questions) {
  const t0 = now();
  const res = await fetch(`${HTTP}/v2/systemone`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ model: "sarvam-prism", state, questions }),
  });
  if (!res.ok) throw new Error(`decision: ${res.status} ${await res.text()}`);
  return { answers: (await res.json()).answers, ms: now() - t0 };
}

// Streams a reply from 105B Conversations.
export async function chat(system, user, maxTokens = 80) {
  const t0 = now();
  const res = await fetch(`${HTTP}/v2/chat/completions`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({
      model: "sarvam-105b-conversations", stream: true, max_tokens: maxTokens, temperature: 0.3,
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    }),
  });
  if (!res.ok) throw new Error(`chat: ${res.status} ${await res.text()}`);
  let first, text = "", rest = "";
  const decoder = new TextDecoder();
  for await (const part of res.body) {
    rest += decoder.decode(part, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:") || line.includes("[DONE]")) continue;
      const piece = JSON.parse(line.slice(5)).choices?.[0]?.delta?.content;
      if (piece) { first ??= now(); text += piece; }
    }
  }
  return { text: text.trim(), firstMs: first - t0, ms: now() - t0 };
}

export const ms = (n) => `${Math.round(n)} ms`;
export const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
