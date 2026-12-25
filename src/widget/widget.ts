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

let view: View | null = null;
let setup: Setup | null = null;
let picked = new Set<string>();
let pickedFor = "";
let lastBusy = 0;
let open = false;
let micProblem = "";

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

function fill(id: string, parts: (Node | null)[] | null): void {
  const section = $(id);
  section.hidden = !parts?.length;
  section.replaceChildren(...(parts ?? []).filter((part) => part !== null));
}

function draw(): void {
  const busy = view && view.state !== "idle";
  if (busy || view?.problem) lastBusy = Date.now();
  const lively = busy || open || Date.now() - lastBusy < LINGER_MS;
  const asking = view?.card ?? null;
  card.dataset.look = view?.state === "idle" && asking ? "needs" : (view?.state ?? "idle");
  $("state").textContent = headline();

  fill("setup", setup && (!setup.key || setup.t3 !== "connected") && (!setup.key || open || !view?.connections.length) ? drawSetup(setup) : null);
  fill("ask", asking ? drawAsk(asking) : null);

  const problem = micProblem || view?.problem;
  const talk: Node[] = [];
  if (view && lively) {
    if (view.heard) talk.push(make("div", "label", "You"), make("p", "", view.heard));
    if (view.said) talk.push(make("div", "label", "Rightu"), make("p", "said", view.said));
  }
  if (problem) talk.push(make("p", "problem", problem));
  fill("talk", talk);

  const threads = view?.threads ?? [];
  const shown = lively || asking ? threads.slice(0, open ? 8 : 4) : [];
  fill("threads", shown.length ? shown.map(drawThread) : null);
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
  const parts: Node[] = [make("div", "label", `${thread.app}, ${thread.title}`)];
  if (pending.kind === "approval") {
    parts.push(make("p", "", `${pending.title}?`));
    if (pending.detail) parts.push(make("code", "", pending.detail));
    const row = make("div", "buttons");
    row.append(
      button("Yes", "yes", () => app.send("approve", thread.key, pending.id, true)),
      button("No", "no", () => app.send("approve", thread.key, pending.id, false)),
      make("span", "label", "or just say it"),
    );
    parts.push(row);
  } else if (question) {
    if (pickedFor !== pending.id + question.id) (pickedFor = pending.id + question.id), (picked = new Set());
    parts.push(make("p", "", question.text));
    question.options.forEach((option, i) => {
      const row = make("button", "option");
      row.type = "button";
      row.role = question.multiple ? "checkbox" : "radio";
      row.ariaChecked = String(picked.has(option.label));
      row.title = option.description ?? "";
      row.append(make("span", "box"), make("span", "", `${i + 1} ${option.label}`));
      row.onclick = () => {
        if (!question.multiple) return app.send("pick", thread.key, pending.id, [option.label]);
        if (!picked.delete(option.label)) picked.add(option.label);
        draw();
      };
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

function drawSetup(now: Setup): Node[] {
  if (!now.key) {
    // Kept while typing, so a redraw does not clear it.
    const old = $("setup").querySelector("input");
    if (old) return [...$("setup").childNodes];
    const input = make("input");
    input.type = "password";
    input.placeholder = "Sarvam API key";
    input.ariaLabel = "Sarvam API key";
    const save = () => input.value.trim() && app.send("saveKey", input.value);
    input.onkeydown = (event) => event.key === "Enter" && save();
    return [make("p", "", "Add your Sarvam API key to start."), input, button("Save", "yes", save)];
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
app.on("audio", (pcm) => speaker.play(pcm));
app.on("hush", () => speaker.hush());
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
