import { LANGUAGES } from "../core/languages.ts";
import type { Card, View } from "../core/rightu.ts";
import { voiceGroups } from "../core/voices.ts";
import type { Bridge, Setup, Welcome } from "../main/bridge.ts";
import type { Mood, Who } from "./avatar.ts";
import { Dots } from "./dots.ts";
import { charsSaid, Prompter } from "./prompter.ts";
import { keyField, stopRecording } from "./keyfield.ts";
import { Mic, Speaker } from "./sound.ts";
import { BEHIND, SIZES } from "../main/window.ts";
import { arrange, isBusy, MOODS, noteUpdates, SELF, Stack, type Arranged, type Hands, type Session } from "./stack.ts";

declare global {
  interface Window {
    rightu: Bridge;
  }
}

const app = window.rightu;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $("stage");
/** How long the last words stay on screen once nothing is happening. */
const SAID_MS = 12_000;
const HEARD_MS = 8000;
const SETTLE_MS = 700;
/** Moving from one bubble to the next leaves a small gap. */
const LEAVE_MS = 500;
/** On the way down to what is shown below, the mouse passes other bubbles. One counts only when it rests there. */
const PASS_MS = 350;

let view: View | null = null;
let setup: Setup | null = null;
let picked = new Set<string>();
let cardId = "";
let cardSince = 0;
/** When words were last said, by Rightu and by the user. */
let saidAt = 0;
let heardAt = 0;
let problemAt = 0;
/** Sessions that ended and were not clicked yet. */
const updates = new Set<string>();
/** The session under the mouse, "more", or null. */
let pointed: string | null = null;
/** The list of the hidden sessions: open while pointed at, kept open with a click, or shut with a click while the mouse is still there. */
let list: "" | "pointed" | "kept" | "shut" = "";
/** Its order when it opened. A session that moves up while the mouse is on its way would be the wrong one to click. */
let order: string[] = [];
/** The mouse is over any part of Rightu. */
let near = false;
let micProblem = "";
let showSettings = false;

const STATUS: Record<Session["status"], string> = { running: "working", waiting: "waiting for you", finished: "done", failed: "failed", stopped: "stopped", idle: "quiet" };

const speaker = new Speaker();
const said = new Prompter("said");
const heard = new Prompter("heard");
for (const [name, prompter] of [["said", said], ["heard", heard]] as const) {
  const line = make("div", `line ${name}`);
  line.append(prompter.element);
  $("talk").append(line);
}
const hands: Hands = {
  press: () => app.send("press"),
  release: () => app.send("release"),
  focus: (key) => {
    // A click on an update puts it away. A pinned one stays, so it comes to the front like the others.
    if (updates.delete(key) && !isPinned(key)) draw();
    else app.send("focus", key);
  },
  tap: (key) => {
    const threads = view?.threads ?? [];
    const session = threads.find((thread) => thread.key === key);
    if (!session || isBusy(session) || isPinned(key)) return;
    // The last one stays, because one is always shown.
    const next = threads.find((thread) => thread.key !== key && (isBusy(thread) || updates.has(thread.key)));
    updates.delete(key);
    // What the user says next goes to the one in front, so the two must change together.
    if (next && session.focused) app.send("focus", next.key);
    draw();
  },
  dragStart: () => app.send("dragStart"),
  drag: (dx, dy) => app.send("drag", dx, dy),
  more: () => {
    list = list === "kept" ? "shut" : "kept";
    draw();
  },
};
const stack = new Stack($("stack"), hands);
const dots = new Dots($("dots"), hands);
/** Which look is on screen now. */
let look: Setup["look"] | null = null;

/** Both looks show the same words. In the small one they are inside the bar. */
function wear(next: Setup["look"]): void {
  if (next === look) return;
  look = next;
  const small = next === "dots";
  document.body.classList.toggle("tiny", small);
  $("dots").hidden = !small;
  $("stack").hidden = small;
  if (small) (stack.clear(), dots.words.append($("talk")));
  else $("about").after($("talk"));
}

// --- Drawing ---

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function button(text: string, className: string, click: () => void): HTMLButtonElement {
  const element = make("button", `button solid ${className}`, text);
  element.type = "button";
  element.onclick = click;
  return element;
}

/** A message, on the left from Rightu and on the right from the user, like in a texting app. */
function bubble(side: "it" | "me", ...parts: Node[]): HTMLElement {
  const element = make("div", `bubble solid ${side}`);
  element.append(...parts);
  return element;
}

/** The first steps of the introduction. Nothing is heard or said yet. */
const early = () => setup?.welcome === "apps" || setup?.welcome === "listen";

const drawn = new Map<string, string>();

/** Redraws a section only when what it shows has changed. A redraw during a click would lose the click. */
function fill(id: string, content: unknown, build: () => Node[]): void {
  const now = JSON.stringify(content || null);
  if (drawn.get(id) === now) return;
  drawn.set(id, now);
  const parts = content ? build() : [];
  const section = $(id);
  // The settings always have the same controls, so the keyboard can stay on the one it was on.
  const controls = () => [...section.querySelectorAll<HTMLElement>("button, select, input")];
  const at = id === "settings" ? controls().indexOf(document.activeElement as HTMLElement) : -1;
  section.hidden = !parts.length;
  section.replaceChildren(...parts);
  if (at >= 0) controls()[at]?.focus({ preventScroll: true });
}

/** The highest the window can be, also after it was moved to another screen. */
const HIGHEST = 760;

function draw(): void {
  const room = `${Math.min(HIGHEST, (screen.availHeight || HIGHEST) / (setup?.size ?? 1))}px`;
  if (stage.style.getPropertyValue("--room") !== room) stage.style.setProperty("--room", room);
  const asking = early() ? null : (view?.card ?? null);
  const focused = view?.threads.find((thread) => thread.focused)?.key ?? null;
  const front = (view?.state === "idle" && asking?.thread.key) || focused;
  const standing = arrange(view?.threads ?? [], front, updates, setup?.pinned);
  const who: Who = standing.front?.from ?? "rightu";
  if (!standing.more.length) list = "";
  stack.open = list === "kept";
  wear(setup?.look ?? "bubbles");
  if (look === "dots") dots.show(standing, who, mood(standing.front), STATUS);
  else stack.show(standing, who, mood(standing.front));

  const { text, always } = headline();
  $("state").textContent = text;
  $("gear").classList.toggle("on", (near && !setup?.welcome) || showSettings);

  const hidden = !showSettings && (list === "pointed" || list === "kept") ? inOrder(standing.more) : null;
  const session = showSettings || hidden || pointed === null ? null : aboutOf(pointed, standing);
  const about = hidden ?? session;
  const full = (view?.threads.filter(({ key }) => isPinned(key)).length ?? 0) >= BEHIND;
  const scrolled = $("about").querySelector(".list")?.scrollTop ?? 0;
  // Without the time, which changes all the time while a session works.
  const shown = about && [about].flat().map(({ at, ...one }) => (hidden ? { ...one, content: "" } : one));
  fill("about", about && { shown, list: Boolean(hidden), full, pinned: setup?.pinned }, () => [hidden ? drawList(hidden, full) : drawAbout(session!, full)]);
  $("about").querySelector(".list")?.scrollTo(0, scrolled);
  fill("mic", setup?.key && setup.mic === "blocked", () => [
    bubble("it", make("p", "", "Rightu can't hear you. Turn it on under Microphone in System Settings.")),
    button("Open System Settings", "choice", () => app.send("micSettings")),
  ]);
  // A connection that T3 Code has ended is there, but doesn't count as connected.
  const refused = near && setup?.t3 === "not-connected" && view?.connections.some(({ agent }) => agent === "t3code");
  const needsSetup = setup && !showSettings && (!setup.key || setup.welcome || !view?.connections.length || refused);
  fill("setup", needsSetup && { key: setup!.key, welcome: setup!.welcome, t3: setup!.t3, opencode: setup!.opencode, first: setup!.first, listening: setup!.listening, talkKey: setup!.talkKey, talkKeyProblem: setup!.talkKeyProblem, problem: setup!.keyProblem, t3Problem: setup!.t3Problem, pastes }, () => drawSetup(setup!));
  fill("ask", asking && { asking, picked: [...picked] }, () => drawAsk(asking!));
  fill("settings", showSettings && setup && { setup, voiceOf }, () => drawSettings(setup!));

  const problem = micProblem || (view?.problem && (near || Date.now() - problemAt < SAID_MS) ? view.problem : "");
  $("problem").hidden = !problem;
  if ($("problem").textContent !== problem) $("problem").textContent = problem;
  talk();
  // The words, or the bubble about a session, already say what is going on.
  const quiet = !about && !$("talk").classList.contains("words");
  $("state").classList.toggle("on", Boolean(text) && (always || (near && quiet)));
}

/** The words, as they are spoken. While there is sound this runs on every frame. */
function talk(): void {
  const now = Date.now();
  const speaking = view?.state === "speaking" || speaker.playing;
  if (speaking) saidAt = now;
  const showSaid = Boolean(view?.said) && !early() && (now - saidAt < SAID_MS || said.element.matches(":hover"));
  const showHeard = Boolean(view?.heard) && (now - heardAt < HEARD_MS || view?.state === "thinking" || heard.element.matches(":hover"));
  if (showSaid) said.show(view!.said, view!.muted ? null : charsSaid(view!.said, speaker.lines));
  else said.hide();
  if (showHeard) heard.show(view!.heard, null);
  else heard.hide();
  // Both at once: Rightu moves to the left, and the user's words come in on the right below it.
  $("talk").classList.toggle("both", showSaid && showHeard);
  $("talk").classList.toggle("words", showSaid || showHeard);
  (look === "dots" ? dots : stack).level = speaker.playing ? speaker.level : view?.hearing ? mic.level : 0;
}

let frame = 0;
function follow(): void {
  frame = 0;
  if (!speaker.playing && !view?.hearing) return talk();
  talk();
  frame = requestAnimationFrame(follow);
}
const followNow = () => void (frame ||= requestAnimationFrame(follow));

function mood(front: Session | null): Mood {
  if (!setup) return "ready";
  if (!setup.key) return "needs";
  if (early()) return "ready";
  if (setup.mic === "blocked" || setup.micOff) return "asleep";
  // Its own voice reaches the microphone too. Only words show that somebody else is talking.
  if (view?.hearing && (view.state !== "speaking" || Date.now() - heardAt < 1500)) return "listening";
  if (view?.state === "thinking") return "thinking";
  if (view?.state === "speaking") return "speaking";
  if (view?.card) return "needs";
  // With nothing to say or hear, the one in front shows how its own work is going.
  return (front && MOODS[front.status]) ?? "ready";
}

/** The short status under the avatar. What the user has to know stays, and the rest shows near the mouse. */
function headline(): { text: string; always: boolean } {
  const tell = (text: string, always = false) => ({ text, always });
  if (!setup) return tell("");
  if (!setup.key) return tell(setup.welcome ? "" : "needs a key", true);
  if (early()) return tell("");
  if (setup.mic !== "allowed") return tell(setup.hint, true);
  if (view?.state === "listening" || view?.hearing) return tell("listening");
  if (view?.state === "thinking") return tell("one second");
  if (view?.state === "speaking") return tell("talking");
  if (view?.card) return tell("needs you");
  if (setup.micOff) return tell("microphone off", true);
  if (view?.muted) return tell("voice off", true);
  if (view?.connections.length && !view.connections.some(({ up }) => up)) return tell(`waiting for ${view.connections[0]!.label}`, true);
  const working = view?.threads.filter((thread) => thread.status === "running").length;
  if (working) return tell(`${working} working`);
  return tell(setup.listening === "always" ? "ready, just talk" : setup.hint);
}

const isPinned = (key: string) => Boolean(setup?.pinned.includes(key));

function inOrder(more: Session[]): Session[] {
  order.push(...more.map(({ key }) => key).filter((key) => !order.includes(key)));
  return [...more].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}

/** What the bubble under the mouse stands for. */
function aboutOf(key: string, { front, behind }: Arranged): Session | null {
  const session = key === SELF ? null : [front, ...behind].find((one) => one?.key === key);
  // While it asks something, that is already on screen.
  return session && session.key !== view?.card?.thread.key ? session : null;
}

/** Where a session is from and how it is doing. */
function whoOf(session: Session): HTMLElement {
  const top = make("div", "who");
  top.append(make("span", `dot ${session.from}`), make("span", "", `${session.app} · ${session.project}`), make("span", `status ${session.status}`, STATUS[session.status]));
  return top;
}

function pinButton({ key, title }: Session, full: boolean): HTMLElement {
  const on = isPinned(key);
  const element = make("button", on ? "pin on" : "pin");
  element.type = "button";
  element.ariaLabel = `${on ? "Unpin" : "Pin"} ${title}`;
  element.title = on ? "Unpin" : "Keep on screen";
  element.ariaPressed = String(on);
  element.disabled = full && !on;
  element.append(($("pin-icon") as unknown as HTMLTemplateElement).content.cloneNode(true));
  element.onclick = () => app.send("pin", key, !on);
  return element;
}

/** The hidden sessions. A click brings one to the front. */
function drawList(sessions: Session[], full: boolean): Node {
  const entries = sessions.map((session) => {
    const open = make("button", "open");
    open.type = "button";
    open.append(whoOf(session), make("p", "title", session.title));
    open.onclick = () => {
      list = "";
      pointed = null;
      app.send("focus", session.key);
      draw();
    };
    const entry = make("div", "entry");
    entry.append(open, pinButton(session, full));
    return entry;
  });
  const all = bubble("it", ...(full ? [make("p", "label", `${BEHIND} sessions are pinned. Unpin one to pin another.`)] : []), ...entries);
  all.classList.add("list");
  return all;
}

function drawAbout(session: Session, full: boolean): Node {
  const top = whoOf(session);
  top.append(pinButton(session, full));
  return bubble("it", top, make("p", "title", session.title), ...(session.content ? [make("p", "content", session.content)] : []));
}

function drawAsk({ thread, pending, question }: Card): Node[] {
  const id = pending.id + (question?.id ?? "");
  if (cardId !== id) (cardId = id), (cardSince = Date.now()), (picked = new Set());
  /** A click meant for the request that was here a moment ago must not count for this one. */
  const settled = (act: () => void) => () => void (Date.now() - cardSince > SETTLE_MS && act());
  const label = make("div", "label", `${thread.app}, ${thread.title}`);
  const choices = make("div", "choices");
  if (pending.kind === "approval") {
    const { always } = pending;
    const answer = (allow: boolean, forever?: boolean) => settled(() => (forever ? app.send("approve", thread.key, pending.id, allow, true) : app.send("approve", thread.key, pending.id, allow)));
    choices.append(
      button("Yes", "choice yes", answer(true)),
      ...(always ? [button(always.scope === "thread" ? "For this thread" : "Always", "choice", answer(true, true))] : []),
      button("No", "choice no", answer(false)),
    );
    const covers = always?.covers.length ? [make("div", "label", `Always allows ${always.covers.join(", ")} in this project.`)] : [];
    const pair = make("div", "pair");
    pair.append(bubble("it", label, make("p", "", `${pending.title}?`), ...(pending.detail ? [make("code", "", pending.detail)] : []), ...covers), choices);
    return [pair];
  }
  if (!question) return [];
  question.options.forEach((option, i) => {
    const row = button("", "choice option", settled(() => {
      if (!question.multiple) return app.send("pick", thread.key, pending.id, [option.label]);
      if (!picked.delete(option.label)) picked.add(option.label);
      draw();
    }));
    row.role = question.multiple ? "checkbox" : "radio";
    row.ariaChecked = String(picked.has(option.label));
    row.append(make("span", "number", String(i + 1)), make("span", "name", option.label));
    if (option.description) row.append(make("span", "more-about", option.description));
    choices.append(row);
  });
  if (question.multiple && picked.size) choices.append(button("Send", "choice send", () => app.send("pick", thread.key, pending.id, [...picked])));
  return [bubble("it", label, make("p", "", question.text)), choices];
}

function row(name: string, control: HTMLElement, hint = "", problem = ""): HTMLElement {
  const line = make("label", "row");
  line.append(make("span", "", name), control);
  if (problem || hint) line.append(make("span", problem ? "hint problem" : "hint", problem || hint));
  return line;
}

function toggle(on: boolean, change: (on: boolean) => void): HTMLInputElement {
  const box = make("input");
  box.type = "checkbox";
  box.checked = on;
  box.onchange = () => change(box.checked);
  return box;
}

function appRow(name: string, state: Setup["t3"], connect: () => void, problem = ""): HTMLElement {
  if (state === "connected") return row(name, make("span", "finished", "connected"));
  if (state === "waiting") return row(name, make("span", "label", "not running"));
  if (state === "connecting") return row(name, make("span", "label", "connecting…"));
  if (state === "not-installed") return row(name, make("span", "label", "not found"));
  const line = make("div", "row");
  line.append(make("span", "", name), button("Connect", "small", connect));
  if (problem) line.append(make("span", "hint problem", problem));
  return line;
}

/** The language whose voice is shown in the settings. */
let voiceOf = "hi-IN";

/** A list of voices, with buttons to go through them one by one. Each one says something when it is chosen. */
function voiceRow(chosen: string): HTMLElement {
  const list = make("select", "voices");
  list.ariaLabel = "Voice";
  for (const { title, voices } of voiceGroups(voiceOf)) {
    const group = make("optgroup");
    group.label = title;
    const options = voices.map(({ speaker, name, style }) => new Option(`${name}, ${style}`, speaker));
    if (title) group.append(...options), list.append(group);
    else list.append(...options);
  }
  list.value = chosen;
  const choose = () => app.send("set", "voice", list.value);
  list.onchange = choose;
  const step = (by: number, label: string, sign: string) => {
    const go = button(sign, "step", () => {
      list.selectedIndex = (list.selectedIndex + by + list.length) % list.length;
      choose();
    });
    go.ariaLabel = go.title = label;
    return go;
  };
  const line = make("div", "row voice");
  line.append(step(-1, "Voice before", "‹"), list, step(1, "Next voice", "›"));
  return line;
}

function keyRow(name: string, which: "talkKey" | "micKey", value: string, hint: string, problem: string): HTMLElement {
  const below = make("span", problem ? "hint problem" : "hint", problem || hint);
  const line = make("div", "row");
  const field = keyField({
    value,
    tell: (text) => {
      below.textContent = text || problem || hint;
      below.className = !text && problem ? "hint problem" : "hint";
    },
    recording: (on) => app.send("recordKey", on),
    save: (shortcut) => app.send("set", which, shortcut),
  });
  field.ariaLabel = name;
  line.append(make("span", "", name), field, below);
  return line;
}

const LISTEN_HINTS: Record<Setup["listening"], string> = {
  always: "Sound is sent to Sarvam only while someone is talking.",
  hold: "Hold the talk key while you talk, then let go.",
  press: "Press the talk key once. It hears when you finish.",
};
const SIZE_NAMES: Record<number, string> = { 0.8: "small", 1: "normal", 1.25: "large", 1.5: "extra large" };
function drawSettings(now: Setup): Node[] {
  const looks = make("select");
  looks.append(new Option("bubbles", "bubbles"), new Option("dots", "dots"));
  looks.value = now.look;
  looks.onchange = () => app.send("set", "look", looks.value);
  const listening = make("select");
  listening.append(new Option("all the time", "always"), ...(now.canHold ? [new Option("hold the key", "hold")] : []), new Option("press the key", "press"));
  listening.value = now.listening;
  listening.onchange = () => app.send("set", "listening", listening.value);
  const language = make("select");
  language.append(new Option("Hindi, English", "hi-IN"), ...LANGUAGES.filter(({ code }) => code !== "hi-IN" && code !== "en-IN").map(({ code, name }) => new Option(name, code)));
  language.value = voiceOf;
  language.onchange = () => ((voiceOf = language.value), draw());
  const size = make("select");
  size.append(...SIZES.map((one) => new Option(SIZE_NAMES[one], String(one))));
  size.value = String(now.size);
  size.onchange = () => app.send("set", "size", Number(size.value));
  const layout = make("select");
  layout.append(new Option("stacked", ""), new Option("side by side", "row"));
  layout.value = now.row ? "row" : "";
  layout.onchange = () => app.send("set", "row", layout.value === "row");
  const again = make("div", "row");
  again.append(make("span", "", "Introduction"), button("Show", "small", () => ((showSettings = false), app.send("welcome", "apps"))));
  stopRecording();
  return [
    row("Look", looks),
    row("Listen", listening, LISTEN_HINTS[now.listening]),
    keyRow("Talk key", "talkKey", now.talkKey, "", now.talkKeyProblem),
    keyRow("Microphone key", "micKey", now.micKey, "Turns listening all the time on and off.", now.micKeyProblem),
    row("Voice for", language),
    voiceRow(now.voices[voiceOf]!),
    row("Size", size),
    row("Sessions", layout),
    row("Speak out loud", toggle(!now.muted, (on) => app.send("set", "muted", !on))),
    row("Keep a log on this computer", toggle(now.keepLog, (on) => app.send("set", "keepLog", on))),
    appRow("T3 Code", now.t3, () => app.send("connectT3"), now.t3Problem),
    appRow("OpenCode", now.opencode, () => app.send("connectOpenCode", true)),
    again,
  ];
}

/** Kept here, because drawing again makes a new field. */
let typedKey = "";
let pastes = 0;

/** The introduction: the key, the apps, how it listens, and one permission to practice with. */
const STEPS: (Welcome | "key")[] = ["key", "apps", "listen", "practice"];

/** The buttons under a step, with the dots that say how far it is. */
function under(step: Welcome | "key" | null, ...buttons: Node[]): HTMLElement {
  const line = make("div", "buttons");
  if (step && setup?.welcome) {
    const dots = make("div", "steps");
    dots.append(...STEPS.map((one) => make("i", one === step ? "here" : "")));
    line.append(dots);
  }
  line.append(...buttons);
  return line;
}

const goTo = (step: Welcome | null) => () => app.send("welcome", step);

function drawApps(now: Setup): HTMLElement {
  const none = now.t3 === "not-installed" && now.opencode === "not-installed";
  const box = bubble(
    "it",
    make("p", "", none ? "I work with T3 Code and OpenCode. Install one of them, then connect it here." : "Which app do your agents run in?"),
    appRow("T3 Code", now.t3, () => app.send("connectT3"), now.t3Problem),
    appRow("OpenCode", now.opencode, () => app.send("connectOpenCode", true)),
  );
  box.classList.add("wide");
  return box;
}

function drawWelcome(now: Setup, step: Welcome): Node[] {
  const key = now.talkKeyProblem ? "" : now.talkKey;
  const close = now.first ? [] : [button("Close", "choice", goTo(null))];
  if (step === "apps") {
    const ready = [now.t3, now.opencode].some((state) => state === "connected" || state === "waiting");
    return [drawApps(now), under(step, ...close, button(ready ? "Next" : "Later", ready ? "choice send" : "choice", goTo("listen")))];
  }
  if (step === "listen") {
    const way = (name: string, about: string, value: Setup["listening"]) => {
      const one = button("", "choice way", () => (app.send("set", "listening", value), app.send("welcome", "practice")));
      one.append(make("span", "", name), make("span", "more-about", about));
      return one;
    };
    return [
      bubble("it", make("p", "", "When should I listen?"), make("p", "label", "Sound goes to Sarvam only while someone is talking.")),
      way("All the time", "Just talk. I work out what is meant for me.", "always"),
      way("Only when I hold you", key ? `Or with ${key}.` : "Hold me while you talk.", now.canHold ? "hold" : "press"),
      under(step, ...close),
    ];
  }
  if (step === "practice") {
    const how = now.listening === "always" ? "" : `Hold me while you talk.${!key ? "" : now.holdsKey ? ` Or hold ${key}.` : ` Or press ${key}, talk, and press it again.`}`;
    return [bubble("it", make("p", "", "Let's practice with a pretend agent. When it asks, say “Yes, allow it.”"), ...(how ? [make("p", "label", how)] : [])), under(step, button("Skip", "choice", goTo("done")))];
  }
  const say = make("ul", "say");
  say.append(...["“In the shop project, fix the login bug”", "“How is it going?”", "“Stop”"].map((line) => make("li", "", line)));
  const colours = make("div", "who colours");
  for (const [from, name] of [["claude", "Claude"], ["gemini", "Gemini"], ["opencode", "OpenCode"], ["t3", "others"]]) colours.append(make("span", `dot ${from}`), make("span", "", name));
  return [
    bubble("it", make("p", "", "That's all. Things you can say:"), say, make("p", "label", `Hold me to talk, tap me to make me quiet.${now.listening === "always" ? " If I don't react, start with “Rightu”." : ""}`), colours),
    under(null, button("Start", "choice send", goTo(null))),
  ];
}

function drawSetup(now: Setup): Node[] {
  if (!now.key) {
    const input = make("input", "solid");
    input.type = "password";
    input.placeholder = "Sarvam API key";
    input.ariaLabel = "Sarvam API key";
    input.value = typedKey;
    input.oninput = () => (typedKey = input.value);
    const save = () => input.value.trim() && app.send("saveKey", input.value);
    // Must not return false: that cancels the key, and nothing can be typed or pasted.
    input.onkeydown = (event) => {
      if (event.key === "Enter") save();
    };
    // Paste works even when the window doesn't get the keyboard.
    const buttons = under("key", button("Get a key", "choice", () => app.send("getKey")), button("Paste", "choice", () => app.send("pasteKey")), button("Save", "choice send", save));
    queueMicrotask(() => input.focus());
    const hello = now.welcome ? [make("p", "", "Hi, I'm Rightu. I tell you when your coding agents are done or stuck, and you just talk back."), make("p", "label", "First, I need your Sarvam API key.")] : [make("p", "", "Add your Sarvam API key.")];
    return [bubble("it", ...hello, ...(now.keyProblem ? [make("p", "problem", now.keyProblem)] : [])), input, buttons];
  }
  return now.welcome ? drawWelcome(now, now.welcome) : [drawApps(now)];
}

// --- Sound ---

const mic = new Mic(
  (pcm) => app.send("sound", pcm),
  () => app.send("soundEnd"),
  (error) => micFailed(error),
);

/** Called without an error when the microphone is back. */
function micFailed(error?: DOMException): void {
  micProblem = !error ? "" : error.name === "NotAllowedError" ? "Rightu is not allowed to use the microphone." : "No microphone was found.";
  draw();
}

app.on("mic", (on) => {
  if (!on) return void mic.stop();
  micProblem = "";
  mic.start().catch((error: DOMException) => {
    app.send("micProblem", error.message);
    micFailed(error);
  });
});
app.on("openMic", (on) => {
  if (on) micProblem = "";
  mic.stayOpen(on).catch(micFailed);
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
app.on("audio", (sound, line) => speaker.play(sound, line));
speaker.onSpeech = (left, gap) => {
  app.send("playing", left, gap);
  followNow();
};
app.on("lineEnd", (id) => speaker.end(id));
app.on("hush", () => speaker.hush());
app.on("hold", (on) => {
  speaker.hold(on);
  if (!on) followNow();
});
app.on("view", (next) => {
  if (next.heard !== view?.heard) heardAt = Date.now();
  if (next.said !== view?.said) saidAt = Date.now();
  if (next.problem && next.problem !== view?.problem) problemAt = Date.now();
  noteUpdates(updates, view?.threads ?? [], next.threads);
  view = next;
  if (next.hearing) followNow();
  draw();
});
app.on("setup", (next) => {
  setup = next;
  stack.row = next.row;
  document.documentElement.style.setProperty("--tall", `${screen.availHeight / next.size}px`);
  draw();
});

// --- The mouse ---

let solid = false;
let at = "";
let leaving: ReturnType<typeof setTimeout> | undefined;
let passing: ReturnType<typeof setTimeout> | undefined;
/** How high the mouse is on the screen, and how high it was when it came to what it points at. */
let mouseY = 0;
let cameY = 0;

function turn(key: string | null, on: boolean): void {
  if (key !== "more") list = list === "kept" ? list : "";
  else if (!list) (list = "pointed"), (order = []);
  near = on;
  pointed = key;
  cameY = mouseY;
  draw();
}

function point(target: Element | null): void {
  const on = Boolean(target?.closest(".solid"));
  if (on !== solid) app.send("solid", (solid = on));
  clearTimeout(leaving);
  clearTimeout(passing);
  if (!on) {
    if (near) leaving = setTimeout(turn, LEAVE_MS, null, false);
    return;
  }
  // What is shown about a bubble stays while the mouse is on it.
  const key = target!.closest("#about") ? pointed : (target!.closest<HTMLElement>("[data-key]")?.dataset.key ?? null);
  if (near && key === pointed) return;
  if (near && !$("about").hidden && mouseY > cameY) passing = setTimeout(turn, PASS_MS, key, true);
  else turn(key, true);
}
document.addEventListener("mousemove", (event) => {
  // When the window itself moves, the mouse has not. Following that would make the bubbles flicker.
  const now = `${event.screenX} ${event.screenY}`;
  if (now === at) return;
  at = now;
  mouseY = event.screenY;
  point(event.target as Element);
});
document.documentElement.addEventListener("mouseleave", () => point(null));
document.oncontextmenu = (event) => {
  event.preventDefault();
  app.send("menu", (event.target as Element).closest<HTMLElement>(".session")?.dataset.key);
};
new ResizeObserver(() => app.send("height", Math.ceil(stage.getBoundingClientRect().height))).observe(stage);
setInterval(() => view?.state === "idle" && draw(), 1000);
app.send("ready");
