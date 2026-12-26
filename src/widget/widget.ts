import type { Card, View } from "../core/rightu.ts";
import type { Bridge, Setup } from "../main/bridge.ts";
import { Mic, Speaker } from "./sound.ts";

declare global {
  interface Window {
    rightu: Bridge;
  }
}

const app = window.rightu;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const card = $("card");
const mark = $<HTMLButtonElement>("mark");
/** How long the last words stay on screen once nothing is happening. */
const LINGER_MS = 12_000;
const SETTLE_MS = 700;

let view: View | null = null;
let setup: Setup | null = null;
let picked = new Set<string>();
let cardId = "";
let cardSince = 0;
let lastBusy = 0;
let open = false;
let micProblem = "";
let showSettings = false;

const STATUS: Record<View["threads"][number]["status"], string> = { running: "working", waiting: "waiting", finished: "done", failed: "failed", stopped: "stopped", idle: "" };

// --- Drawing ---

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function button(text: string, className: string, click: () => void): HTMLButtonElement {
  const element = make("button", `button ${className}`, text);
  element.type = "button";
  element.onclick = click;
  return element;
}

const drawn = new Map<string, string>();

/** Redraws a section only when what it shows has changed. A redraw during a click would lose the click. */
function fill(id: string, content: unknown, build: () => Node[]): void {
  const now = JSON.stringify(content ?? null);
  if (drawn.get(id) === now) return;
  drawn.set(id, now);
  const parts = content ? build() : [];
  const section = $(id);
  section.hidden = !parts.length;
  section.replaceChildren(...parts);
}

function draw(): void {
  const busy = view && view.state !== "idle";
  if (busy || view?.problem) lastBusy = Date.now();
  const lively = busy || open || Date.now() - lastBusy < LINGER_MS;
  const asking = view?.card ?? null;
  card.dataset.look = view?.state === "idle" && asking ? "needs" : (view?.state ?? "idle");
  $("state").textContent = headline();

  fill("settings", showSettings && setup, () => drawSettings(setup!));
  const needsSetup = setup && !showSettings && (!setup.key || setup.t3 !== "connected") && (!setup.key || open || !view?.connections.length);
  fill("setup", needsSetup && { key: setup!.key, t3: setup!.t3, problem: setup!.keyProblem, pastes }, () => drawSetup(setup!));
  fill("ask", asking && { asking, picked: [...picked] }, () => drawAsk(asking!));

  const heard = lively && view?.heard;
  const said = lively && view?.said;
  const problem = micProblem || view?.problem;
  fill("talk", (heard || said || problem) && { heard, said, problem }, () => {
    const parts: Node[] = [];
    if (heard) parts.push(make("div", "label", "You"), make("p", "", heard));
    if (said) parts.push(make("div", "label", "Rightu"), make("p", "said", said));
    if (problem) parts.push(make("p", "problem", problem));
    return parts;
  });
  $("talk").scrollTop = $("talk").scrollHeight; // the newest words are at the bottom

  const shown = lively || asking ? (view?.threads ?? []).slice(0, open ? 8 : 4) : [];
  fill("threads", shown.length > 0 && shown, () => shown.map(drawThread));
  requestAnimationFrame(() => app.send("height", Math.ceil(card.getBoundingClientRect().height) + 12));
}

function headline(): string {
  if (!setup?.key) return "needs a key";
  if (!view) return "";
  if (view.state === "listening") return "listening";
  if (view.state === "thinking") return "one second";
  if (view.state === "speaking") return "talking";
  if (view.card) return "needs you";
  if (view.muted) return "muted";
  if (view.connections.length && !view.connections.some(({ up }) => up)) return `waiting for ${view.connections[0]!.label}`;
  const working = view.threads.filter((thread) => thread.status === "running").length;
  return working ? `${working} working` : (setup.hint ?? "");
}

function drawAsk({ thread, pending, question }: Card): Node[] {
  const id = pending.id + (question?.id ?? "");
  if (cardId !== id) (cardId = id), (cardSince = Date.now()), (picked = new Set());
  /** A click meant for the request that was here a moment ago must not count for this one. */
  const settled = (act: () => void) => () => void (Date.now() - cardSince > SETTLE_MS && act());
  const parts: Node[] = [make("div", "label", `${thread.app}, ${thread.title}`)];
  if (pending.kind === "approval") {
    parts.push(make("p", "", `${pending.title}?`));
    if (pending.detail) parts.push(make("code", "", pending.detail));
    const row = make("div", "buttons");
    row.append(
      button("Yes", "yes", settled(() => app.send("approve", thread.key, pending.id, true))),
      ...(pending.always ? [button(pending.always.scope === "thread" ? "For this thread" : "Always", "yes", settled(() => app.send("approve", thread.key, pending.id, true, true)))] : []),
      button("No", "no", settled(() => app.send("approve", thread.key, pending.id, false))),
      ...(pending.always ? [] : [make("span", "label", "or just say it")]),
    );
    parts.push(row);
    if (pending.always?.covers.length) parts.push(make("span", "label", `Always allows ${pending.always.covers.join(", ")} in this project.`));
  } else if (question) {
    parts.push(make("p", "", question.text));
    question.options.forEach((option, i) => {
      const row = make("button", "option");
      row.type = "button";
      row.role = question.multiple ? "checkbox" : "radio";
      row.ariaChecked = String(picked.has(option.label));
      row.title = option.description ?? "";
      row.append(make("span", "box"), make("span", "", `${i + 1} ${option.label}`));
      row.onclick = settled(() => {
        if (!question.multiple) return app.send("pick", thread.key, pending.id, [option.label]);
        if (!picked.delete(option.label)) picked.add(option.label);
        draw();
      });
      parts.push(row);
    });
    if (question.multiple && picked.size) parts.push(button("Send", "yes", () => app.send("pick", thread.key, pending.id, [...picked])));
  }
  return parts;
}

function drawThread(thread: View["threads"][number]): Node {
  const row = make("button", `thread${thread.focused ? " focused" : ""}`);
  row.type = "button";
  row.title = `${thread.title} in ${thread.project}`;
  row.append(make("span", "", thread.title), make("span", "app", thread.app), make("span", `status ${thread.status}`, STATUS[thread.status]));
  row.onclick = () => app.send("focus", thread.key);
  return row;
}

function row(name: string, control: HTMLElement, hint = ""): HTMLElement {
  const line = make("label", "row");
  line.append(make("span", "", name), control);
  if (hint) line.append(make("span", "hint", hint));
  return line;
}

function toggle(on: boolean, change: (on: boolean) => void): HTMLInputElement {
  const box = make("input");
  box.type = "checkbox";
  box.checked = on;
  box.onchange = () => change(box.checked);
  return box;
}

function appRow(name: string, state: Setup["t3"], connect: () => void): HTMLElement {
  if (state === "connected") return row(name, make("span", "finished", "connected"));
  if (state === "waiting") return row(name, make("span", "label", "not running"));
  if (state === "not-installed") return row(name, make("span", "label", "not found"));
  const line = make("div", "row");
  line.append(make("span", "", name), button("Connect", "yes", connect));
  return line;
}

function drawSettings(now: Setup): Node[] {
  const listening = make("select");
  listening.append(new Option("all the time", "always"), new Option("with a key", "key"));
  listening.value = now.listening;
  listening.onchange = () => app.send("set", "listening", listening.value);
  const voice = make("select");
  voice.append(...now.voices.map(({ speaker, name }) => new Option(name, speaker)));
  voice.value = now.voice;
  voice.onchange = () => app.send("set", "voice", voice.value);
  const key = make("input");
  key.value = now.talkKey;
  key.placeholder = "none";
  key.onchange = () => app.send("set", "talkKey", key.value);
  const micKey = make("input");
  micKey.value = now.micKey;
  micKey.placeholder = "none";
  micKey.onchange = () => app.send("set", "micKey", micKey.value);
  return [
    row("Listen", listening, now.listening === "always" ? "Sound is sent to Sarvam only while someone is talking." : ""),
    row("Talk key", key),
    row("Microphone key", micKey, "Turns listening all the time on and off."),
    row("Voice", voice, "For Hindi and English."),
    row("Speak out loud", toggle(!now.muted, (on) => app.send("set", "muted", !on))),
    row("Keep a log on this computer", toggle(now.keepLog, (on) => app.send("set", "keepLog", on))),
    appRow("T3 Code", now.t3, () => app.send("connectT3")),
    appRow("OpenCode", now.opencode, () => app.send("connectOpenCode", true)),
  ];
}

/** Kept here, because drawing again makes a new field. */
let typedKey = "";
let pastes = 0;

function drawSetup(now: Setup): Node[] {
  if (!now.key) {
    const input = make("input");
    input.type = "password";
    input.placeholder = "Sarvam API key";
    input.ariaLabel = "Sarvam API key";
    input.value = typedKey;
    input.oninput = () => (typedKey = input.value);
    const save = () => input.value.trim() && app.send("saveKey", input.value);
    input.onkeydown = (event) => event.key === "Enter" && save();
    const row = make("div", "buttons");
    // Works even when the window doesn't get the keyboard.
    row.append(button("Paste", "", () => app.send("pasteKey")), button("Save", "yes", save));
    queueMicrotask(() => input.focus());
    return [make("p", "", "Add your Sarvam API key to start."), input, ...(now.keyProblem ? [make("p", "no", now.keyProblem)] : []), row];
  }
  if (now.t3 === "not-installed") return [make("p", "", "T3 Code was not found on this computer.")];
  return [
    make("p", "", "Connect to T3 Code to see your threads and send them messages."),
    button("Connect T3 Code", "yes", () => app.send("connectT3")),
  ];
}

// --- Sound ---

const speaker = new Speaker();
const mic = new Mic(
  (pcm) => {
    card.style.setProperty("--level", mic.level.toFixed(2));
    app.send("sound", pcm);
  },
  () => app.send("soundEnd"),
);

app.on("mic", (on) => {
  if (!on) return void mic.stop();
  micProblem = "";
  mic.start().catch((error: DOMException) => {
    micProblem = error.name === "NotAllowedError" ? "Rightu is not allowed to use the microphone." : "No microphone was found.";
    app.send("micProblem", error.message);
    draw();
  });
});
app.on("openMic", (on) => {
  if (on) micProblem = "";
  mic.stayOpen(on).catch((error: DOMException) => {
    micProblem = error.name === "NotAllowedError" ? "Rightu is not allowed to use the microphone." : "No microphone was found.";
    draw();
  });
});
app.on("pasted", (text) => {
  typedKey = text.trim();
  pastes++;
  draw();
});
app.on("settings", () => {
  showSettings = true;
  draw();
});
$("gear").onclick = () => {
  showSettings = !showSettings;
  draw();
};
app.on("audio", (pcm) => speaker.play(pcm));
app.on("hush", () => speaker.hush());
app.on("hold", (on) => speaker.hold(on));
app.on("view", (next) => {
  view = next;
  draw();
});
app.on("setup", (next) => {
  setup = next;
  draw();
});

// --- Hands ---

mark.onpointerdown = (event) => {
  if (event.button !== 0) return;
  mark.setPointerCapture(event.pointerId);
  app.send("press");
};
mark.onpointerup = () => app.send("release");
mark.onpointercancel = () => app.send("release");
mark.onkeydown = (event) => {
  if ((event.key === " " || event.key === "Enter") && !event.repeat) app.send("press");
};
mark.onkeyup = (event) => {
  if (event.key === " " || event.key === "Enter") app.send("release");
};
document.body.onmouseenter = () => ((open = true), draw());
document.body.onmouseleave = () => ((open = false), draw());
document.oncontextmenu = (event) => {
  event.preventDefault();
  app.send("menu");
};
setInterval(() => view?.state === "idle" && draw(), 3000);
app.send("ready");
