import { app, BrowserWindow, clipboard, globalShortcut, ipcMain, Menu, net, powerMonitor, protocol, screen, session, shell, type MenuItemConstructorOptions, type Rectangle } from "electron";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { OpenCodeConnector } from "../connectors/opencode.ts";
import { T3CodeConnector } from "../connectors/t3code.ts";
import { T3_REFUSED } from "../connectors/t3rpc.ts";
import { controlPath, serveControl } from "../core/control.ts";
import { Director } from "../core/director.ts";
import { pickTerms, projectTerms } from "../core/keyterms.ts";
import { Hearing } from "../core/hearing.ts";
import { LANGUAGES, languageFor } from "../core/languages.ts";
import { languagesOf } from "../core/voices.ts";
import { OpenMic } from "../core/openmic.ts";
import { Rightu } from "../core/rightu.ts";
import { problem, SarvamApi } from "../core/sarvam/api.ts";
import { Voice, VOICE_RATE } from "../core/sarvam/voice.ts";
import type { Connector } from "../core/types.ts";
import type { FromWidget, Setup, ToWidget, Welcome } from "./bridge.ts";
import { configDir, loadConfig, saveConfig } from "./config.ts";
import { openDesktop, type Desktop, onSway } from "./desktop.ts";
import { readable, written } from "./keys.ts";
import { forSway } from "./swaykeys.ts";
import { Log } from "./log.ts";
import { menuBarIcon, openMicSettings, watchMicrophone, type MicAccess } from "./mac.ts";
import { openCodeAccess, serviceFile } from "./opencodeaccess.ts";
import { Practice } from "./practice.ts";
import { Secrets } from "./secrets.ts";
import { issueT3Token, t3Command, t3Url } from "./t3access.ts";
import { watchKeyUp } from "./keyup.ts";
import { avatarOf, BEHIND, dragged, heightFor, reach, SIZES, START_HEIGHT, widthFor, within, type Look, type Point } from "./window.ts";

const RETRY_MS = 10_000;
/** The widget sends a little more sound after the key goes up. This is only a safety net. */
const TAIL_LIMIT_MS = 800;
const TAP_MS = 250;
const KEY_REFUSED = problem(403);
/** Waits this long for the last words of the practice. */
const PRACTICED_MS = 5000;
const KEY_PAGE = "https://indus.sarvam.ai";
/** Stops listening even if the key release was missed. */
const LONGEST_MS = 90_000;
/** After one press, somebody has this long to begin. */
const BEGIN_MS = 8000;

const onMac = process.platform === "darwin";
/** Clicks on the empty parts can pass to the app behind, while the widget still sees the mouse move. Linux can't do both. */
const clickThrough = onMac || process.platform === "win32";
// The keychain entry is named after this, so changing it would lose every saved key.
app.setName("rightu");
// A packaged app is out of the Dock from the start. This is for running from source.
if (onMac) app.setActivationPolicy("accessory");
protocol.registerSchemesAsPrivileged([{ scheme: "rightu", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (process.platform === "linux") app.commandLine.appendSwitch("enable-features", "GlobalShortcutsPortal");

const dir = configDir();
app.setPath("userData", join(dir, "window"));
// The project's own .env is only for running from source.
for (const file of [...(app.isPackaged ? [] : [join(app.getAppPath(), ".env")]), join(dir, ".env")]) if (existsSync(file)) process.loadEnvFile(file);
const config = loadConfig(dir);
const log = new Log(dir);

let window: BrowserWindow | null = null;
let rightu: Rightu | null = null;
let desktop: Desktop | null = null;
let secrets: Secrets;
let closing: (() => void)[] = [];
let quitting = false;
/** Show the key field, because the key is missing, was refused, or the user wants to change it. */
let askForKey = false;
let keyProblem = "";
/** T3 Code no longer accepts the saved token, so the Connect button comes back. */
let t3Refused = false;
let t3Problem = "";
let micOff = false;
let micAccess: MicAccess = onMac ? "asking" : "allowed";
/** The step of the introduction, or null once it is over. */
let welcome: Welcome | null = config.welcome ? "apps" : null;
/** In its first steps Rightu shows what it finds, but doesn't listen or speak yet. To practice, there is only the pretend thread. */
const stageOf = (step: Welcome | null) => (step === "apps" || step === "listen" ? "quiet" : step === "practice" ? "practice" : "real");
let t3Connecting = false;
/** What was wrong with a key that was typed in the settings. */
let typedWrong: { talkKey?: string; micKey?: string } = {};

const send = <K extends keyof ToWidget>(channel: K, ...args: ToWidget[K]) => window?.webContents.send(channel, ...args);
const hear = <K extends keyof FromWidget>(channel: K, handler: (...args: FromWidget[K]) => void) =>
  ipcMain.on(channel, (event, ...args) => {
    if (event.senderFrame?.url.startsWith("rightu://widget/")) handler(...(args as FromWidget[K]));
  });

const sarvamKey = () => process.env.SARVAM_API_KEY || process.env.sarvam_key || secrets.get("sarvam");
const t3Token = () => process.env.RIGHTU_T3_TOKEN || secrets.get("t3code");

// --- Talking ---

let tail: NodeJS.Timeout | undefined;
let longest: NodeJS.Timeout | undefined;
let pressedAt = 0;
let strayStop = 0;
/** After one press of the key, the end of the talking ends the listening too. */
let untilDone = false;
let nobody: NodeJS.Timeout | undefined;
let unwatchKey: (() => void) | null = null;
const listening = () => rightu?.view.state === "listening";
const canHold = onMac || onSway();
/** With the microphone open anyway, one press is enough. On Sway the key has always been held. */
const holdsKey = () => config.hold && canHold && (config.listening === "key" || onSway());
const sentence = new OpenMic({ start: () => clearTimeout(nobody), sound: () => {}, end: () => untilDone && talk.stop() }, { longestMs: LONGEST_MS });
function untilTheyFinish(): void {
  sentence.reset();
  untilDone = true;
  nobody = setTimeout(() => talk.cancel(), BEGIN_MS);
}
/** However the listening ends, nothing waits for its end any more. */
function settleTalk(): void {
  untilDone = false;
  clearTimeout(nobody);
  clearTimeout(longest);
  unwatchKey?.();
  unwatchKey = null;
}
const talk = {
  /** The talk key went down. */
  down() {
    if (listening()) return holdsKey() && unwatchKey ? undefined : talk.stop();
    talk.start();
    if (!listening()) return;
    if (!holdsKey()) return untilTheyFinish();
    if (onSway()) return;
    unwatchKey = watchKeyUp(config.shortcut ?? "", (how) => {
      unwatchKey = null;
      if (!listening()) return;
      if (how === "unseen") untilTheyFinish();
      else if (how === "tap") talk.cancel();
      else talk.stop();
    });
  },
  /** And up again. Only Sway says so. */
  up() {
    if (holdsKey()) talk.stop();
  },
  start() {
    // On Sway, press and release are two separate commands, and on a quick tap they can arrive swapped.
    if (!rightu || stageOf(welcome) === "quiet" || Date.now() - strayStop < 150) return;
    // The widget says what to do about it.
    if (micAccess !== "allowed") return show();
    pressedAt = Date.now();
    settleTalk();
    clearTimeout(tail);
    rightu.press();
    if (!listening()) return;
    send("mic", true);
    longest = setTimeout(() => talk.stop(), LONGEST_MS);
  },
  stop() {
    if (!listening()) {
      strayStop = Date.now();
      return void send("mic", false);
    }
    // A tap only silences Rightu.
    if (Date.now() - pressedAt < TAP_MS) return talk.cancel();
    settleTalk();
    send("mic", false);
    clearTimeout(tail);
    tail = setTimeout(() => void rightu?.release(), TAIL_LIMIT_MS);
  },
  finish() {
    clearTimeout(tail);
    void rightu?.release();
  },
  cancel() {
    send("mic", false);
    settleTalk();
    clearTimeout(tail);
    rightu?.cancel();
  },
  /** From another program: one press, whatever the key does. */
  toggle() {
    if (listening()) return talk.stop();
    talk.start();
    if (listening()) untilTheyFinish();
  },
};

/** The open microphone. It notices talking on this computer, and only then is anything sent to Sarvam. */
const openMic = new OpenMic({
  start(before) {
    rightu?.speechStart();
    for (const pcm of before) rightu?.audio(pcm);
  },
  sound: (pcm) => rightu?.audio(pcm),
  end: () => void rightu?.speechEnd(),
});
const alwaysOn = () => config.listening === "always" && !micOff && micAccess === "allowed" && stageOf(welcome) !== "quiet" && Boolean(rightu);
/** A key as the settings show it. Sway has its own way of writing them. */
const shown = (key: string | null) => (key && !process.env.SWAYSOCK ? readable(key) : (key ?? ""));

/** From the key: listening all the time on, or off again. The talk key works either way. */
function toggleMic(): void {
  const on = config.listening !== "always" || micOff;
  micOff = false;
  config.listening = on ? "always" : "key";
  saveConfig(dir, config);
  updateMic();
  send("setup", setup());
  // Heard without looking: up for on, down for off.
  send("audio", chime(on ? [660, 990] : [660, 440]));
}

function chime(notes: number[]): Buffer {
  const each = Math.round(VOICE_RATE * 0.09);
  const pcm = Buffer.alloc(notes.length * each * 2);
  notes.forEach((note, n) => {
    for (let i = 0; i < each; i++) pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * note * i) / VOICE_RATE) * Math.sin((Math.PI * i) / each) * 5000), (n * each + i) * 2);
  });
  return pcm;
}

function updateMic(): void {
  if (!alwaysOn()) (rightu?.deaf(), openMic.reset());
  send("openMic", alwaysOn());
}

// --- Starting up ---

/** The voice for each language. One that Sarvam doesn't have is left out. */
function speakers(): Record<string, string> {
  return Object.fromEntries(LANGUAGES.map(({ code, voice }) => [code, [config.voice, config.voices?.[code]].find((one) => one && languagesOf(one).includes(code)) ?? voice]));
}

function setup(): Setup {
  const up = (agent: "t3code" | "opencode") => rightu?.view.connections.find((connection) => connection.agent === agent)?.up;
  const t3Installed = existsSync(config.t3code.home) || t3Command(config.t3code.home) !== "t3";
  const openCodeInstalled = existsSync(dirname(serviceFile())) || Boolean(process.env.OPENCODE_SERVER_PASSWORD);
  return {
    key: Boolean(sarvamKey()) && !askForKey,
    t3: up("t3code") ? "connected" : t3Connecting ? "connecting" : up("t3code") === false && !t3Refused ? "waiting" : t3Installed ? "not-connected" : "not-installed",
    opencode: up("opencode") ? "connected" : up("opencode") === false ? "waiting" : openCodeInstalled ? "not-connected" : "not-installed",
    listening: config.listening === "always" ? "always" : holdsKey() ? "hold" : "press",
    canHold,
    welcome,
    first: config.welcome,
    micOff,
    muted: config.muted,
    look: config.look === "dots" ? "dots" : "bubbles",
    keepLog: config.keepLog,
    voices: speakers(),
    ...look(),
    pinned: config.pinned,
    talkKey: shown(process.env.SWAYSOCK ? config.holdKey : config.shortcut),
    holdsKey: Boolean(process.env.SWAYSOCK),
    micKey: shown(config.micKey),
    talkKeyProblem: typedWrong.talkKey ?? desktop?.problems.talk ?? "",
    micKeyProblem: typedWrong.micKey ?? desktop?.problems.mic ?? "",
    mic: micAccess,
    t3Problem,
    keyProblem,
    hint: micAccess === "asking" ? "allow the microphone" : micAccess === "blocked" ? "no microphone" : config.listening === "always" ? (micOff ? "microphone off" : "listening") : (desktop?.hint(holdsKey()) ?? ""),
  };
}

/** Builds Rightu from the current keys. Runs again when a key or connection is added. */
function begin(): void {
  talk.cancel();
  for (const stop of closing.splice(0)) stop();
  rightu = null;
  const key = sarvamKey();
  if (!key) return void send("setup", setup());

  const language = languageFor("hi-IN"); // Where it starts. It follows the user from there.
  const ears = new Hearing(key, language);
  const voice = new Voice({ key, speaker: speakers()[language.code]!, language: language.code, pace: config.pace });
  const connectors: Connector[] = [];
  const token = t3Token();
  if (stageOf(welcome) === "practice") connectors.push(new Practice(practiced));
  else if (config.t3code.enabled && token) {
    connectors.push(new T3CodeConnector({ access: async () => ({ url: await t3Url(config.t3code.home), token }), permissions: config.t3code.permissions, ...(config.t3code.model && { model: config.t3code.model }) }));
  }
  if (config.opencode.enabled && stageOf(welcome) !== "practice") connectors.push(new OpenCodeConnector({ access: () => openCodeAccess(config.opencode) }));

  const made = new Rightu({
    ears,
    voice,
    speakers: speakers(),
    director: new Director(new SarvamApi(key), language),
    language,
    muted: config.muted || stageOf(welcome) === "quiet",
    connectors,
    defaultAgent: connectors.length === 1 ? connectors[0]!.agent : config.defaultAgent,
    termsFor: async (project, titles, names) => pickTerms({ titles, names, project: project ? await projectTerms(project.path) : [] }),
  });
  made.on("view", (view) => {
    send("view", view);
    if (view.problem !== KEY_REFUSED || askForKey) return;
    askForKey = true;
    send("setup", setup());
  });
  made.on("audio", (mp3, line) => send("audio", mp3, line));
  made.on("lineEnd", (id) => send("lineEnd", id));
  made.on("hush", () => send("hush"));
  made.on("hold", (on) => send("hold", on));
  made.on("trace", (entry) => {
    if (config.keepLog) log.write(entry);
    if (process.env.RIGHTU_DEBUG) console.log(`trace: ${JSON.stringify(entry)}`);
  });
  made.on("timing", (step, ms) => config.keepLog && log.write({ what: "timing", step, ms }));
  if (process.env.RIGHTU_DEBUG) made.on("timing", (step, ms) => console.log(`timing: ${step} ${ms} ms`));
  rightu = made;
  closing.push(() => made.close(), () => ears.close(), () => voice.close());
  for (const connector of connectors) keepTrying(connector);
  // Opening these now saves the wait on the first sentence. If it fails, the first use says why.
  ears.warm().catch(() => {});
  voice.warm().catch(() => {});
  send("setup", setup());
  send("view", made.view);
  updateMic();
}

/** The pretend thread is done. The last step waits until Rightu has said so. */
function practiced(): void {
  const mine = rightu;
  const before = mine?.view.said;
  const from = Date.now();
  let told = false;
  const timer = setInterval(() => {
    if (rightu !== mine || welcome !== "practice") return clearInterval(timer);
    if (mine?.view.state === "speaking" && mine.view.said !== before) told = true;
    if (mine?.view.state !== "idle" || !(told || Date.now() - from > PRACTICED_MS)) return;
    clearInterval(timer);
    introduce("done");
  }, 200);
}

/** Goes to a step of the introduction. Null ends it. */
function introduce(step: Welcome | null): void {
  const before = stageOf(welcome);
  welcome = step;
  if ((!step || step === "done") && config.welcome) (config.welcome = false), saveConfig(dir, config);
  if (step === "practice") micOff = false;
  if (stageOf(step) !== "quiet") askForMic();
  if (stageOf(step) !== before) return begin();
  updateMic();
  send("setup", setup());
}

let unwatch: (() => void) | null = null;
/** A Mac asks the user about the microphone. In the introduction that comes after they chose how Rightu listens. */
function askForMic(): void {
  if (!onMac || unwatch) return;
  unwatch = watchMicrophone((access) => {
    micAccess = access;
    if (access === "blocked") talk.cancel();
    updateMic();
    send("setup", setup());
  });
}

/** The coding app may be started after Rightu. Once connected, the connector reconnects by itself. */
function keepTrying(connector: Connector): void {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  /** The same reason is written down once, not at every try. */
  let told = "";
  const refused = (detail?: string) => {
    if (connector.agent === "t3code") t3Refused = detail === T3_REFUSED;
    send("setup", setup());
  };
  connector.on("connection", (up, detail) => {
    if (up) told = "";
    refused(detail);
  });
  const attempt = () =>
    connector.connect().catch((error: Error) => {
      if (stopped) return;
      refused(error.message);
      if (error.message !== told) console.log(`${connector.label}: ${error.message}. Rightu connects when it can.`);
      told = error.message;
      timer = setTimeout(attempt, RETRY_MS);
    });
  void attempt();
  closing.push(() => {
    stopped = true;
    clearTimeout(timer);
    connector.close();
  });
}

/** config.json can be changed by hand, so an unknown size counts as normal. */
const look = (): Look => ({ size: SIZES.includes(config.size) ? config.size : 1, row: config.row === true });

/** The top right corner. The widget grows down from there. */
function corner(): { x: number; y: number } {
  const area = screen.getPrimaryDisplay().workArea;
  return { x: area.x + area.width - widthFor(look()) - 20, y: area.y + 20 };
}

// --- The window ---

/** The space for the widget on the screen its avatar is on, without the menu bar and the Dock. */
const areaOf = (place: Rectangle) => screen.getDisplayMatching(avatarOf(place, look())).workArea;
const areas = () => screen.getAllDisplays().map((display) => display.workArea);
/** The height it was dragged to. It moves up from there when it would grow past the bottom, and comes back. */
let homeY: number | null = null;
let lastY: number | null = null;
let tall = START_HEIGHT;

function place(height: number): void {
  if (!window) return;
  const now = window.getBounds();
  if (homeY === null || now.y !== lastY) homeY = now.y;
  const area = areaOf(now);
  const next = { x: now.x, y: within(homeY, height, area.y, area.height), width: widthFor(look()), height };
  if (next.y !== now.y || next.height !== now.height || next.width !== now.width) window.setBounds(next);
  lastY = window.getBounds().y;
}

/** After a screen was unplugged or changed, the widget can be left where nobody sees it. */
function bringBack(whole = false): void {
  if (!window) return;
  const now = window.getBounds();
  const near = reach(now, areas(), look());
  // Dragged half off the screen is how the user wants it. After a screen is gone, nobody chose that place.
  if (whole) {
    const area = areaOf({ ...now, ...near });
    near.x = within(near.x, now.width, area.x, area.width);
  }
  if (near.x !== now.x || near.y !== now.y) {
    // Partly on a screen, it only moves as far as it has to. Gone altogether, it goes to the corner.
    const partly = areas().some((area) => now.x < area.x + area.width && now.x + now.width > area.x && now.y < area.y + area.height && now.y + now.height > area.y);
    const to = partly ? near : corner();
    window.setPosition(to.x, to.y);
    homeY = null;
  }
  place(now.height);
}

/** What the widget last said about the mouse being over something. */
let solid = false;
/** A mouse button is down on the widget. */
let buttonDown = false;
/** The avatar is being dragged and the button is still down. */
let holding = false;
/** Where the window was when the drag began. */
let dragFrom: (Point & { homeY: number | null }) | null = null;

function letClicksThrough(): void {
  if (clickThrough) window?.setIgnoreMouseEvents(!(solid || holding), { forward: true });
}

/** The button is up, or can't be followed any more. */
function letGo(): void {
  buttonDown = holding = false;
  letClicksThrough();
}

function dragStart(): void {
  if (!window) return;
  const { x, y } = window.getBounds();
  dragFrom = { x, y, homeY: y === lastY ? homeY : y };
  // A quick flick can be over before this arrives. Then there is nothing to hold on to.
  holding = buttonDown;
  letClicksThrough();
}

function drag(dx: number, dy: number): void {
  if (!window || !dragFrom) return;
  const to = dragged(dragFrom, dx, dy, tall, areas(), look());
  if (!to) return;
  window.setBounds({ ...to, width: widthFor(look()), height: tall });
  lastY = window.getBounds().y;
  // Only moved sideways, it still goes back down to where it was before it grew.
  homeY = to.y === dragFrom.y ? dragFrom.homeY : lastY;
}

function show(): void {
  // Hidden with Cmd+H, the whole app has to come back first.
  if (onMac) app.show();
  bringBack();
  window?.showInactive();
  letClicksThrough();
}

function openWindow(): void {
  window = new BrowserWindow({
    width: widthFor(look()),
    height: heightFor(START_HEIGHT, look())!,
    ...corner(),
    show: false,
    frame: false,
    transparent: true,
    // A Mac draws a shadow around what is on a clear window, and leaves it behind when that moves.
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: "Rightu",
    webPreferences: { preload: join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, autoplayPolicy: "no-user-gesture-required", zoomFactor: look().size },
  });
  window.on("closed", () => (window = null));
  window.setAlwaysOnTop(true, "floating");
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  // Most of the window is empty. The widget says when the mouse is over something.
  solid = buttonDown = holding = false;
  dragFrom = null;
  letClicksThrough();
  window.webContents.on("input-event", (_event, { type }) => {
    if (type === "mouseDown") (buttonDown = true), (holding = false);
    else if (type === "mouseUp") letGo();
  });
  window.on("hide", letGo);
  window.on("show", letClicksThrough);
  // A page that was loaded again starts over. Windows also stops passing on mouse moves until it is asked again.
  window.webContents.on("did-finish-load", () => {
    globalShortcut.setSuspended(false);
    solid = false;
    dragFrom = null;
    if (clickThrough) window?.setIgnoreMouseEvents(false);
    letGo();
  });
  window.webContents.on("render-process-gone", () => ((solid = false), letGo()));
  if (process.env.RIGHTU_DEBUG) window.webContents.on("console-message", ({ message }) => console.log(`widget: ${message}`));
  void window.loadURL("rightu://widget/index.html");
}

/** Bigger or smaller, the avatar stays where it is. */
function redress(): void {
  if (!window) return;
  const { size } = look();
  const now = window.getBounds();
  const width = widthFor(look());
  window.webContents.setZoomFactor(size);
  tall = heightFor(asked, look()) ?? tall;
  window.setBounds({ x: Math.round(now.x + (now.width - width) / 2), y: now.y, width, height: tall });
  bringBack();
}

/** The height the widget last asked for, before its size counts. */
let asked = START_HEIGHT;

function resize(height: number): void {
  const next = heightFor(height, look());
  if (!window || next === null) return;
  asked = height;
  tall = next;
  // While it is being dragged it stays under the mouse, and is not moved to fit the screen.
  if (onMac && holding) window.setBounds({ ...window.getBounds(), height: next });
  else if (onMac) place(next);
  else if (next !== window.getContentSize()[1]) window.setContentSize(widthFor(look()), next);
}

function listenToWidget(): void {
  hear("ready", () => {
    send("setup", setup());
    if (rightu) send("view", rightu.view);
    updateMic();
    if (setup().key) window?.showInactive();
    else {
      // The key has to be typed, so the window needs the keyboard. A Mac doesn't give it to a window like this by itself.
      window?.show();
      app.focus({ steal: true });
      window?.focus();
    }
    setTimeout(() => desktop?.settle(corner()), 150);
  });
  hear("press", talk.start);
  hear("release", talk.stop);
  hear("sound", (pcm) => {
    if (rightu?.view.state === "listening") {
      rightu.audio(pcm);
      if (untilDone) sentence.audio(pcm);
    }
    else if (alwaysOn()) openMic.audio(pcm);
  });
  hear("recordKey", (on) => {
    // The keys Rightu uses now must be recorded too, and ⌘ Q must not quit.
    globalShortcut.setSuspended(Boolean(on));
    window?.webContents.setIgnoreMenuShortcuts(Boolean(on));
    if (on) window?.focus();
  });
  hear("playing", (left, gap) => rightu?.playing(Number(left), Number(gap)));
  hear("set", change);
  hear("connectOpenCode", (on) => {
    config.opencode.enabled = on;
    saveConfig(dir, config);
    connected();
  });
  hear("soundEnd", talk.finish);
  hear("micProblem", (message) => (console.log(`mic: ${message}`), talk.cancel()));
  hear("approve", (key, pendingId, allow, always) => void rightu?.approve(key, pendingId, allow, always === true));
  hear("pick", (key, pendingId, labels) => void rightu?.pick(key, pendingId, labels));
  hear("focus", (key) => rightu?.focus(key));
  hear("pin", (key, on) => pin(String(key), on === true));
  hear("height", resize);
  hear("solid", (on) => ((solid = on === true), letClicksThrough()));
  hear("dragStart", dragStart);
  hear("drag", drag);
  hear("menu", (key) => menu(pinItem(key)).popup(window ? { window } : {}));
  hear("micSettings", openMicSettings);
  hear("pasteKey", () => {
    // Only for the key field, and only when the user clicks Paste.
    if (!setup().key) void Promise.resolve(clipboard.readText()).then((text) => send("pasted", text.slice(0, 400)), () => {});
  });
  hear("getKey", () => void shell.openExternal(KEY_PAGE).catch(() => {}));
  hear("welcome", (step) => (step === null || ["apps", "listen", "practice", "done"].includes(step)) && introduce(step));
  hear("saveKey", (typed) => void saveKey(typed).catch((error: Error) => console.log(error.message)));
  hear("connectT3", () => {
    if (t3Connecting) return;
    t3Problem = "";
    t3Connecting = true;
    send("setup", setup());
    issueT3Token(config.t3code.home)
      .then((token) => {
        // Like the Sarvam key, it is used at once, and doesn't wait for the keychain.
        secrets.set("t3code", token).catch((error: Error) => console.log(`T3 Code's token not saved: ${error.message}`));
        t3Connecting = false;
        connected();
      })
      .catch((error: Error) => (console.log(error.message), (t3Connecting = false), (t3Problem = error.message), send("setup", setup())));
  });
}

/** An app was added. During the practice it is only noted, or the practice would start again. */
const connected = () => (stageOf(welcome) === "practice" ? send("setup", setup()) : begin());

/** Sessions that are gone don't take a place. */
const pinsFull = () => (rightu?.view.threads.filter(({ key }) => config.pinned.includes(key)).length ?? 0) >= BEHIND;

function pin(key: string, on: boolean): void {
  if (on && (config.pinned.includes(key) || pinsFull() || !rightu?.view.threads.some((thread) => thread.key === key))) return;
  config.pinned = on ? [...config.pinned, key] : config.pinned.filter((one) => one !== key);
  saveConfig(dir, config);
  send("setup", setup());
}

/** For the session under the mouse, if there is one. */
function pinItem(key?: string): MenuItemConstructorOptions[] {
  if (!key || !rightu?.view.threads.some((thread) => thread.key === key)) return [];
  const on = config.pinned.includes(key);
  const full = !on && pinsFull();
  return [{ label: on ? "Unpin this session" : full ? `Pin this session (${BEHIND} are pinned already)` : "Pin this session", enabled: !full, click: () => pin(key, !on) }, { type: "separator" }];
}

/** The same menu on the widget and in a Mac's menu bar. */
function menu(first: MenuItemConstructorOptions[] = []): Menu {
  return Menu.buildFromTemplate([
    ...first,
    { label: config.muted ? "Turn voice on" : "Turn voice off", enabled: Boolean(rightu), click: () => change("muted", !config.muted) },
    ...(config.listening === "always" ? [{ label: micOff ? "Turn microphone on" : "Turn microphone off", click: () => change("micOff", !micOff) }] : []),
    { label: "Settings", enabled: stageOf(welcome) === "real", click: () => (show(), send("settings")) },
    { label: "Change Sarvam key", click: () => ((askForKey = true), send("setup", setup()), show(), window?.show(), app.focus({ steal: true }), window?.focus()) },
    { type: "separator" },
    { label: "Quit Rightu", click: () => app.quit() },
  ]);
}

async function saveKey(typed: string): Promise<void> {
  // Copied from a .env file, it can come with its name and quotes.
  const key = typed.trim().replace(/^(?:SARVAM_API_KEY|sarvam_key)\s*=\s*/i, "").replace(/^["']|["']$/g, "").trim();
  keyProblem = "";
  const refused = await new SarvamApi(key).decide({ text: "ok" }, { ok: { type: "noul", instructions: "Is this text?" } }).then(() => false, (error: unknown) => (error as { status?: number }).status === 401 || (error as { status?: number }).status === 403);
  if (refused) {
    keyProblem = "Sarvam did not accept this key. Copy it again from your Sarvam dashboard.";
    askForKey = true;
    return void send("setup", setup());
  }
  askForKey = false;
  // A key typed here wins over one from the environment.
  delete process.env.SARVAM_API_KEY;
  delete process.env.sarvam_key;
  // Saving waits for the keychain, which can ask the user something first. Rightu starts without waiting.
  secrets.set("sarvam", key).catch((error: Error) => console.log(`key not saved: ${error.message}`));
  begin();
}

/** How another program can run the `rightu` command. A packaged app brings its own Node. */
function cliCommand(): string {
  if (!app.isPackaged) return join(app.getAppPath(), "bin", "rightu.mjs");
  return `env ELECTRON_RUN_AS_NODE=1 '${process.execPath}' '${join(process.resourcesPath, "bin", "rightu.mjs")}'`;
}

function change(name: FromWidget["set"][0], value: FromWidget["set"][1]): void {
  if (name === "listening" && value === "always") config.listening = value;
  else if (name === "listening" && (value === "hold" || value === "press")) (config.listening = "key"), (config.hold = value === "hold");
  else if (name === "muted") (config.muted = Boolean(value)), rightu?.mute(config.muted || stageOf(welcome) === "quiet");
  else if (name === "voice" && typeof value === "string" && languagesOf(value).length) {
    const [code = ""] = languagesOf(value);
    if (languagesOf(value).includes("hi-IN")) config.voice = value;
    else config.voices = { ...config.voices, [code]: value };
    rightu?.useVoice(value);
  }
  else if (name === "look" && (value === "bubbles" || value === "dots")) config.look = value;
  else if (name === "keepLog") config.keepLog = Boolean(value);
  else if (name === "size" && SIZES.includes(Number(value))) (config.size = Number(value)), redress();
  else if (name === "row") (config.row = Boolean(value)), bringBack();
  else if (name === "micOff") micOff = Boolean(value);
  else if ((name === "talkKey" || name === "micKey") && typeof value === "string") {
    const typed = value.trim();
    const plain = written(typed);
    const key = process.env.SWAYSOCK ? plain && forSway(plain) : plain;
    delete typedWrong[name];
    if (typed && !key) typedWrong[name] = `Rightu can't use "${typed}". Try another one.`;
    else if (name === "micKey") config.micKey = key || null;
    else if (process.env.SWAYSOCK) config.holdKey = key || null;
    else config.shortcut = key || null;
    globalShortcut.setSuspended(false); // Nothing can be registered until then.
    desktop?.close();
    desktop = openDesktop(config, talk, toggleMic, cliCommand());
  }
  saveConfig(dir, config);
  updateMic();
  send("setup", setup());
}

async function command(name: string, rest: string): Promise<string> {
  if (name === "quit") return setTimeout(() => app.quit(), 50), "";
  if (!rightu) throw new Error("Rightu needs a Sarvam key first. Add it in the widget.");
  if (name === "talk" && (rest === "down" || rest === "up" || rest === "start" || rest === "stop" || rest === "toggle" || rest === "cancel")) return talk[rest](), "";
  if (name === "say") return void rightu.say(rest), "";
  if (name === "mute" || name === "unmute") return change("muted", name === "mute"), "";
  if (name === "mic" && rest === "toggle") return toggleMic(), "";
  if (name === "mic" && (rest === "on" || rest === "off")) return change("micOff", rest === "off"), "";
  if (name === "models") return rightu.models();
  if (name === "status") {
    const { state, threads, connections, problem } = rightu.view;
    return [
      `Rightu is ${state}.`,
      ...connections.map(({ label, up }) => `${label}: ${up ? "connected" : "not connected"}`),
      ...threads.slice(0, 10).map((thread) => `${thread.status.padEnd(8)} ${thread.title} (${thread.project})`),
      ...(problem ? [problem] : []),
    ].join("\n");
  }
  throw new Error(`Unknown command: ${name}`);
}

if (!app.requestSingleInstanceLock()) {
  console.log("Rightu is already running. To start it again, quit it first: node bin/rightu.mjs quit");
  app.quit();
} else {
  app.on("second-instance", show);
  // On a Mac, opening the app again does not start it a second time.
  if (onMac) app.on("activate", show);
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => {
    if (quitting) return;
    quitting = true;
    desktop?.close();
    for (const stop of closing.splice(0)) stop();
  });
  void app.whenReady().then(async () => {
    protocol.handle("rightu", (request) => {
      const name = new URL(request.url).pathname.slice(1);
      if (!/^[a-z]+\.(html|css|js|woff2)$/.test(name)) return new Response("Not found", { status: 404 });
      return net.fetch(pathToFileURL(join(__dirname, "widget", name)).toString());
    });
    // The microphone is the only thing the widget may ask for.
    session.defaultSession.setPermissionRequestHandler((_contents, permission, allow, details) => {
      allow(permission === "media" && "mediaTypes" in details && !details.mediaTypes?.includes("video"));
    });
    secrets = await Secrets.load(dir);
    desktop = openDesktop(config, talk, toggleMic, cliCommand());
    try {
      const control = await serveControl(controlPath(), command);
      app.on("will-quit", () => void control.close());
    } catch (error) {
      console.log((error as Error).message);
    }
    // Without this menu a Mac has no Cmd+V, also when the menu is not on screen.
    if (onMac) Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }]));
    listenToWidget();
    openWindow();
    begin();
    if (onMac) {
      const tray = menuBarIcon(() => {
        const visible = window?.isVisible();
        return menu([{ label: visible ? "Hide Rightu" : "Show Rightu", click: () => (visible ? window?.hide() : show()) }, { type: "separator" }]);
      });
      // Asking now means the first sentence is not lost to the question.
      if (!welcome) askForMic();
      app.on("will-quit", () => (unwatch?.(), tray.destroy()));
      const settled = () => setTimeout(() => bringBack(true), 500);
      screen.on("display-removed", settled);
      screen.on("display-added", settled);
      screen.on("display-metrics-changed", settled);
    }
    // Nothing says when T3 Code or OpenCode is installed.
    setInterval(() => (welcome === "apps" || (!rightu?.view.connections.length && !welcome)) && send("setup", setup()), 3000);
    // A microphone that was open when the computer went to sleep can stay silent afterwards.
    powerMonitor.on("resume", () => (send("openMic", false), updateMic()));
  });
}
