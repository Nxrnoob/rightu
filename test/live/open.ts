// Plays recordings to all of Rightu in real time: the open microphone, the real ears and models, and two pretend apps.
//   node test/live/open.ts [id ...]          --key: as if a key was held for the whole recording
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Director } from "../../src/core/director.ts";
import { Hearing } from "../../src/core/hearing.ts";
import { pickTerms } from "../../src/core/keyterms.ts";
import { OpenMic } from "../../src/core/openmic.ts";
import { Rightu, type Trace } from "../../src/core/rightu.ts";
import { api } from "../sim/engine.ts";
import { FakeApp } from "../sim/fake.ts";

const folder = process.env.RECORDINGS ?? "recordings";
const key = process.env.SARVAM_API_KEY ?? process.env.sarvam_key ?? "";
const held = process.argv.includes("--key");
const groups = JSON.parse(readFileSync("tools/record/scenarios.json", "utf8")) as { group: string; items: { id: string; do: string }[] }[];
const asked = process.argv.slice(2).filter((one) => !one.startsWith("--"));
const items = groups.flatMap((group) => group.items).filter((item) => (!asked.length || asked.includes(item.id)) && existsSync(join(folder, `${item.id}.wav`)));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function play(id: string): Promise<string[]> {
  const running = id === "stop";
  const t3 = new FakeApp("t3code", ["website", "sidekick", "vicious"], [
    { project: "website", title: "Homepage design", minutes: 5, status: running ? "running" : "finished", reply: "The home page has a new header and three sections. The build passes. It is not adapted to phones yet." },
    { project: "website", title: "Login page", minutes: 40, reply: "The login page works on the desktop. The button sits below the keyboard on phones. Two tests fail." },
    { project: "sidekick", title: "Sidekick", minutes: 90, reply: "The app is installed on the Pixel. Nothing is committed yet." },
    { project: "vicious", title: "Vicious features", minutes: 200, reply: "The server config has a rate limit of 60." },
  ]);
  const oc = new FakeApp("opencode", ["website", "i3"], [{ project: "i3", title: "Dynamic i3bar media module", minutes: 300, reply: "The bar prints idle when paused." }]);
  const ears = new Hearing(key);
  const trace: Trace[] = [];
  const rightu = new Rightu({
    ears, voice: { say: async (text, audio) => audio(new Uint8Array(), Math.max(20, text.length * 4) / 1000), hush() {} }, director: new Director(api), connectors: [t3, oc], defaultAgent: "t3code",
    termsFor: async (_project, titles, names) => pickTerms({ titles, names, project: [] }),
    pace: { gap: 20, progressHold: 4000, progressEvery: 30_000, answer: 1500, retry: 500 },
  });
  rightu.on("trace", (entry) => trace.push(entry));
  await ears.warm();
  await t3.connect();
  await oc.connect();
  await sleep(700);
  const first = t3.named("Homepage design")!;
  rightu.focus(first.key);
  if (id === "yes" || id === "no") {
    t3.set(first.id, { status: "running" });
    t3.set(first.id, { status: "waiting", pending: { kind: "approval", id: "1", title: "Run a command", detail: "npm install sharp" } });
  } else if (id === "pick") {
    t3.set(first.id, { status: "running" });
    t3.set(first.id, { status: "waiting", pending: { kind: "question", id: "1", questions: [{ id: "q", text: "Which header do you want?", multiple: false, options: [{ label: "Sticky" }, { label: "Transparent" }, { label: "Plain" }] }] } });
  } else await rightu.say("What is running?"); // Puts it in a conversation
  await sleep(id === "yes" || id === "no" || id === "pick" ? 4500 : 3500);
  const from = trace.length;
  t3.did.length = 0;

  const mic = new OpenMic({ start: (before) => (rightu.speechStart(), before.forEach((pcm) => rightu.audio(pcm))), sound: (pcm) => rightu.audio(pcm), end: () => void rightu.speechEnd() });
  const pcm = readFileSync(join(folder, `${id}.wav`)).subarray(44);
  if (held) rightu.press();
  for (let at = 0; at < pcm.length; at += 3200) {
    if (held) rightu.audio(pcm.subarray(at, at + 3200));
    else mic.audio(pcm.subarray(at, at + 3200));
    await sleep(100);
  }
  if (held) await rightu.release();
  else for (let i = 0; i < 25; i++) (mic.audio(Buffer.alloc(3200)), await sleep(100));
  for (let still = 0, seen = trace.length; still < 20; still++) {
    await sleep(100);
    if (trace.length !== seen || rightu.view.state !== "idle") (still = 0), (seen = trace.length);
  }
  const lines = trace.slice(from).flatMap((entry) => {
    if (entry.what === "understood") return [`HEARD ${String(entry.text)}   (${String(entry.kind)} ${Number(entry.sure).toFixed(2)}, for Rightu ${Number(entry.addressed).toFixed(2)}, finished ${Number(entry.complete).toFixed(2)}, task ${String(entry.task)})`];
    if (entry.what === "said") return [`RIGHTU ${String(entry.text)}`];
    if (entry.what === "ignored" || entry.what === "hearing failed") return [`(did nothing: ${String(entry.why ?? entry.error)})`];
    return entry.what === "waiting for the rest" ? ["(waits for the rest)"] : [];
  });
  rightu.close();
  ears.close();
  return [...lines, ...[...t3.did, ...oc.did].map((line) => `DID ${line}`)];
}

// The words stay next to the recordings, on this computer.
const file = join(folder, "results.json");
const results: Record<string, string> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const queue = [...items];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let item = queue.shift(); item; item = queue.shift()) {
    const got = (await play(item.id).catch((error) => [`failed: ${error}`])).join("\n");
    console.log(`\n### ${item.id}: ${item.do}\n${got}`);
    results[`${item.id}${held ? " (key held)" : ""}`] = got;
  }
}));
writeFileSync(file, JSON.stringify(results, null, 1));
const plain = (text: string) => text.replace(/ {3}\(.*\)$/gm, "").replace(/^HEARD (.*)$/gm, "- Heard: $1").replace(/^RIGHTU (.*)$/gm, "- Rightu: **$1**").replace(/^DID (.*)$/gm, "- Did: $1").replace(/^\((.*)\)$/gm, "- ($1)");
const part = (mode: string) => groups.flatMap((group) => group.items).filter((item) => results[item.id + mode]).map((item) => `### ${item.id}\n\n${item.do}\n\n${plain(results[item.id + mode]!)}`).join("\n\n");
writeFileSync(join(folder, "results.md"), `# Your recordings\n\nWhat Rightu heard, said and did with two pretend apps. This file and the recordings are not in Git.\n\n## Open microphone\n\n${part("")}\n\n## Key held\n\n${part(" (key held)")}\n`);
process.exit(0);
