// Starts the real app on a Mac and tries what only a Mac does: microphone permission, shortcuts, screens, hiding,
// and changing microphones. The microphone and the permission are pretend ones, so nobody is asked anything.
//   node build.mjs && node test/app/mac.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = 9379;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const home = mkdtempSync(join(tmpdir(), "rightu-mac-"));
const t3home = join(home, "t3");
mkdirSync(join(t3home, "bin"), { recursive: true });
writeFileSync(join(t3home, "bin", "t3"), "#!/bin/sh\necho secret-output\nexit 1\n");
chmodSync(join(t3home, "bin", "t3"), 0o755);
writeFileSync(join(home, "config.json"), JSON.stringify({ listening: "always", t3code: { enabled: false, home: t3home }, opencode: { enabled: false } }));
// Loaded before the app: answers for the system, and runs what the test asks for inside the app.
writeFileSync(
  join(home, "hook.cjs"),
  `const electron = require("electron");
  let mic = "not-determined", answer;
  const asked = new Promise((resolve) => (answer = resolve));
  electron.systemPreferences.askForMediaAccess = () => asked;
  electron.systemPreferences.getMediaAccessStatus = () => mic;
  const opened = [];
  electron.shell.openExternal = async (url) => void opened.push(url);
  const setMic = (now) => { mic = now; answer(now === "granted"); };
  const win = () => electron.BrowserWindow.getAllWindows()[0];
  process.on("message", async ({ id, code }) => {
    try { process.send({ id, value: await eval(code) }); } catch (error) { process.send({ id, error: String(error) }); }
  });`,
);

const electron = createRequire(import.meta.url)("electron");
const app = spawn(electron, ["-r", join(home, "hook.cjs"), ".", `--remote-debugging-port=${PORT}`, "--use-fake-device-for-media-stream"], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, SARVAM_API_KEY: "sk_not_a_real_key", RIGHTU_HOME: home, RIGHTU_SOCKET: join(home, "r.sock"), RIGHTU_DEBUG: "" },
  stdio: ["ignore", "inherit", "inherit", "ipc"],
});
let ids = 0;
const waiting = new Map();
app.on("message", ({ id, value, error }) => (error ? waiting.get(id).reject(new Error(error)) : waiting.get(id).resolve(value)));
/** Runs in the app behind the widget. */
const main = (code) => new Promise((resolve, reject) => (waiting.set(++ids, { resolve, reject }), app.send({ id: ids, code })));

let failed = false;
let doing = "starting";
try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    target = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).then((list) => list.find((one) => one.type === "page")).catch(() => null);
    if (!target) await sleep(200);
  }
  assert.ok(target, "the app did not start");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => (ws.onopen = resolve));
  const answers = new Map();
  ws.onmessage = ({ data }) => (({ id, result }) => answers.get(id)?.(result))(JSON.parse(data));
  /** Runs in the widget. */
  const page = async (expression) => {
    const { result, exceptionDetails } = await new Promise((resolve) => (answers.set(++ids, resolve), ws.send(JSON.stringify({ id: ids, method: "Runtime.evaluate", params: { expression, returnByValue: true, awaitPromise: true } }))));
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const until = async (what, check, tries = 50) => {
    for (let i = 0; i < tries; i++) {
      if (await check()) return;
      await sleep(100);
    }
    throw new Error(`${what}. On screen: ${await page("document.body.innerText.replace(/\\n+/g, ' / ')")}`);
  };
  const shows = (text) => page(`document.body.innerText.includes(${JSON.stringify(text)})`);
  const press = (label) => page(`[...document.querySelectorAll("button")].find((one) => one.textContent === ${JSON.stringify(label)}).click()`);
  const step = async (name, act) => ((doing = name), await act(), console.log(`ok: ${name}`));

  // On a busy computer the blank page before the widget can still be there.
  await until("the widget did not load", () => page("location.protocol === 'rightu:' && document.readyState === 'complete' && Boolean(navigator.mediaDevices)"));
  // Counts how often the widget opens the microphone, and which one it finds.
  await page(`{
    window.opened = 0; window.device = "one";
    const media = navigator.mediaDevices, open = media.getUserMedia.bind(media);
    media.getUserMedia = async (wanted) => { if (window.device === "none") throw new DOMException("gone", "NotFoundError"); window.stream = window.voice ? window.voice.out.stream.clone() : await open(wanted); window.opened++; return window.stream; };
    media.enumerateDevices = async () => [{ kind: "audioinput", deviceId: "default", groupId: window.device, label: window.device }];
  }`);
  const opened = () => page("window.opened");
  const live = () => page("Boolean(window.stream?.getAudioTracks().some((track) => track.readyState === 'live'))");

  await step("no Dock icon, and an icon in the menu bar that fits it", async () => {
    const type = execFileSync("lsappinfo", ["info", "-only", "ApplicationType", String(app.pid)], { encoding: "utf8" });
    assert.match(type, /UIElement/, type);
    const [template, sizes] = await main(`(() => { const icon = electron.nativeImage.createFromPath(require("node:path").join(electron.app.getAppPath(), "dist", "trayTemplate.png")); return [icon.isTemplateImage(), icon.getScaleFactors()]; })()`);
    assert.equal(template, true);
    assert.deepEqual(sizes, [1, 2]);
  });
  await step("while the Mac asks about the microphone, it says so and does not listen", async () => {
    await until("it doesn't say it", () => shows("allow the microphone"));
    assert.equal(await opened(), 0);
  });
  await step("a refused microphone is explained, with a way to System Settings", async () => {
    await main(`setMic("denied")`);
    await until("it is not explained", () => shows("Rightu can't hear you"));
    assert.ok(await shows("no microphone"));
    await press("Open System Settings");
    await until("System Settings did not open", async () => (await main("opened")).some((url) => url.includes("Privacy_Microphone")));
    assert.equal(await opened(), 0);
  });
  await step("once it is allowed, it listens without a restart", async () => {
    await main(`setMic("granted")`);
    await until("the microphone did not open", async () => (await opened()) === 1 && (await live()));
    await until("it still complains", async () => !(await shows("Rightu can't hear you")) && !(await shows("no microphone")));
  });
  await step("another microphone is followed, and the same one is left alone", async () => {
    const change = (device) => page(`(window.device = ${JSON.stringify(device)}, navigator.mediaDevices.dispatchEvent(new Event("devicechange")), 0)`);
    await change("one");
    await sleep(900);
    assert.equal(await opened(), 1);
    await change("two");
    await until("it stayed on the old one", async () => (await opened()) === 2 && (await live()));
    await change("none");
    await until("a missing one is not reported", () => shows("No microphone was found."));
    await change("three");
    await until("it did not come back", async () => (await opened()) === 3 && (await live()) && !(await shows("No microphone was found.")));
  });
  await step("turned off while the microphone changes, it stays off", async () => {
    const before = await opened();
    await page(`{
      const media = navigator.mediaDevices, list = media.enumerateDevices;
      window.device = "four";
      media.enumerateDevices = async () => (await new Promise((resolve) => setTimeout(resolve, 600)), list());
      media.dispatchEvent(new Event("devicechange"));
      setTimeout(() => window.rightu.send("set", "micOff", true), 800);
      setTimeout(() => (media.enumerateDevices = list), 1300);
    }`);
    await sleep(1800);
    assert.equal(await live(), false, "the microphone is still open");
    assert.equal(await opened(), before, "it was opened again");
    await page(`window.rightu.send("set", "micOff", false)`);
    await until("it did not come back", async () => (await opened()) === before + 1 && (await live()));
  });
  await step("after sleep the microphone is opened again", async () => {
    await main(`electron.powerMonitor.emit("resume")`);
    await until("it was not", async () => (await opened()) === 5 && (await live()));
  });

  await page("document.getElementById('gear').click()");
  await until("the settings did not open", () => shows("Talk key"));
  const keys = () => page("[...document.querySelectorAll('#settings .keys')].map((one) => one.textContent)");
  /** Clicks a key field, and presses keys as a keyboard would. Modifiers: 1 is ⌥, 2 is ⌃, 4 is ⌘ and 8 is ⇧. */
  const record = (n) => page(`document.querySelectorAll('#settings .keys')[${n}].click()`);
  const press1 = async (code, key, modifiers) => {
    for (const type of ["rawKeyDown", "keyUp"]) await new Promise((resolve) => (answers.set(++ids, resolve), ws.send(JSON.stringify({ id: ids, method: "Input.dispatchKeyEvent", params: { type, code, key, modifiers } }))));
  };
  const clear = (n) => page(`document.querySelectorAll('#settings .keyfield')[${n}].querySelector('.clear').click()`);
  const saved = () => JSON.parse(readFileSync(join(home, "config.json"), "utf8"));
  const registered = (key) => main(`electron.globalShortcut.isRegistered(${JSON.stringify(key)})`);
  await step("a key is recorded when it is pressed, also the one in use", async () => {
    assert.deepEqual(await keys(), ["⇧ ⌘ Space", "⌥ ⇧ ⌘ Space"]);
    await main("globalThis.suspended = []; { const real = electron.globalShortcut.setSuspended.bind(electron.globalShortcut); electron.globalShortcut.setSuspended = (on) => (suspended.push(on), real(on)); }");
    await record(0);
    await until("it doesn't wait for keys", async () => (await keys())[0] === "Press the keys" && (await main("suspended.at(-1)")) === true);
    await press1("ShiftLeft", "Shift", 8);
    assert.match((await keys())[0], /^⇧ …$|Press the keys/);
    await press1("Space", " ", 12);
    await until("the key in use was not recorded", async () => (await keys())[0] === "⇧ ⌘ Space" && (await registered("Shift+Command+Space")) && (await main("suspended.at(-1)")) === false);
    await record(0);
    await press1("F19", "F19", 7);
    await until("the key was not taken", async () => (await registered("Control+Alt+Command+F19")) && (await keys())[0] === "⌃ ⌥ ⌘ F19");
    assert.equal(await registered("Shift+Command+Space"), false, "the old key still works");
  });
  await step("a key that would be missed by other apps, or is used already, is explained", async () => {
    await record(1);
    await press1("KeyK", "k", 0);
    await until("a plain key is not explained", () => shows("Other apps need that key."));
    assert.equal(await registered("K"), false, "it took the plain K");
    await press1("Escape", "Escape", 0);
    await until("Esc doesn't keep the old key", async () => (await keys())[1] === "⌥ ⇧ ⌘ Space" && !(await shows("Other apps need")));
    await record(1);
    await press1("F19", "F19", 7);
    await until("a used key is not explained", () => shows("⌃ ⌥ ⌘ F19 can't be used here."));
    await clear(1);
    await until("it can't be emptied", async () => (await keys())[1] === "Click to set" && !(await shows("can't be used")) && saved().micKey === null);
    await clear(0);
    await until("the talk key can't be emptied", async () => (await keys())[0] === "Click to set" && saved().shortcut === null);
  });
  await step("when T3 Code can't be connected, it says why", async () => {
    await page(`[...document.querySelectorAll("#settings .row")].find((row) => row.textContent.startsWith("T3 Code")).querySelector("button").click()`);
    await until("it says nothing", () => page("Boolean(document.querySelector('#settings .hint.problem'))"));
    assert.equal(await shows("secret-output"), false, "the command's output is on screen");
  });

  const bounds = () => main("win().getBounds()");
  const area = await main("electron.screen.getPrimaryDisplay().workArea");
  console.log(`room on the screen: ${area.width} x ${area.height}, settings: ${(await bounds()).height}`);
  await step("at the bottom of the screen it grows up, and goes back", async () => {
    const tall = (await bounds()).height;
    await page("document.getElementById('gear').click()");
    await until("it did not shrink", async () => (await bounds()).height < tall);
    await sleep(300);
    const small = (await bounds()).height;
    const low = area.y + area.height - small - 5;
    await main(`win().setPosition(${area.x + 100}, ${low})`);
    await page("document.getElementById('gear').click()");
    await until("it did not grow", async () => (await bounds()).height > small + 100);
    await sleep(300);
    const grown = await bounds();
    assert.ok(grown.y + grown.height <= area.y + area.height, `it ends at ${grown.y + grown.height}, and the screen at ${area.y + area.height}`);
    await page("document.getElementById('gear').click()");
    await until("it did not go back", async () => (await bounds()).y === low);
  });
  await step("after a screen is unplugged it is where it can be seen", async () => {
    await main(`win().setBounds({ ...win().getBounds(), x: ${area.x + area.width + 3000}, y: ${area.y + 300} })`);
    await main(`electron.screen.emit("display-removed")`);
    await until("it did not come back", async () => {
      const now = await bounds();
      return now.x >= area.x && now.x + now.width <= area.x + area.width;
    });
  });
  await step("hidden, it comes back when the app is opened again", async () => {
    for (const hide of ["win().hide()", "electron.app.hide()"]) {
      await main(hide);
      await until("it did not hide", async () => !(await main("win().isVisible()")));
      await main(`electron.app.emit("activate")`);
      await until(`it did not come back after ${hide}`, () => main("win().isVisible()"));
    }
  });
  await step("on top of other apps, on every desktop", async () => {
    assert.deepEqual(await main("[win().isAlwaysOnTop(), win().isVisibleOnAllWorkspaces()]"), [true, true]);
  });
  // From here on the microphone hears a pretend voice, and the test says when the key is let go.
  await main(`{
    const shortcuts = electron.globalShortcut, register = shortcuts.register.bind(shortcuts);
    globalThis.keysDown = new Map();
    shortcuts.register = (key, act) => (keysDown.set(key, act), register(key, act));
    const run = require("node:child_process");
    globalThis.watching = [];
    run.execFile = (file, args, options, done) => {
      const one = { file, modifier: args.at(-1), killed: false, letGo: (how) => done(null, how + "\\n") };
      watching.push(one);
      return { kill: () => (one.killed = true) };
    };
    globalThis.states = [];
    const contents = win().webContents, send = contents.send.bind(contents);
    contents.send = (name, ...args) => { if (name === "view" && states.at(-1) !== args[0].state) states.push(args[0].state); send(name, ...args); };
  }`);
  await page(`{
    const context = new AudioContext(), out = context.createMediaStreamDestination(), tone = context.createOscillator(), gain = context.createGain();
    tone.frequency.value = 180; gain.gain.value = 0;
    tone.connect(gain).connect(out); tone.start();
    window.voice = { out, talk: (on) => (gain.gain.value = on ? 0.3 : 0) };
  }`);
  await page("document.querySelector('#settings .row') || document.getElementById('gear').click()");
  const talk = (on) => page(`(voice.talk(${on}), 0)`);
  const down = () => main(`(keysDown.get("Control+Alt+Command+F19")(), 0)`);
  const states = () => main("states");
  const listenTo = async (way) => {
    await page(`(window.rightu.send("set", "listening", ${JSON.stringify(way)}), 0)`);
    await until("it was not saved", () => page(`[...document.querySelectorAll("#settings select")].find((one) => [...one.options].some(({ value }) => value === "press"))?.value === ${JSON.stringify(way)}`));
    await main("(states.length = watching.length = 0)");
  };
  await page(`(window.rightu.send("set", "talkKey", "Control+Alt+Command+F19"), 0)`);
  await until("the key was not taken", () => main(`keysDown.has("Control+Alt+Command+F19")`));

  await step("holding the key: it listens through pauses until the key is let go", async () => {
    await listenTo("hold");
    assert.deepEqual([saved().listening, saved().hold], ["key", true]);
    await until("it doesn't say how", () => shows("Hold the talk key while you talk, then let go."));
    await down();
    await until("it does not listen", async () => (await states()).at(-1) === "listening");
    assert.deepEqual(await main("watching.map((one) => [one.file, one.modifier])"), [["/usr/bin/osascript", "yes"]]);
    await sleep(700);
    await talk(true);
    await sleep(800);
    await talk(false);
    await down(); // Windows repeats a held key. That must not end it.
    await sleep(1800);
    assert.equal((await states()).at(-1), "listening", "a pause ended it");
    await main(`watching[0].letGo("up")`);
    await until("it did not go on", async () => (await states()).includes("thinking"));
  });
  await step("a tap on the held key only makes it quiet", async () => {
    await until("it is still busy", async () => (await states()).at(-1) === "idle", 100);
    await main("(states.length = watching.length = 0)");
    await down();
    await main(`watching[0].letGo("tap")`);
    await until("it went on listening", async () => (await states()).at(-1) === "idle");
    assert.equal((await states()).includes("thinking"), false);
  });
  await step("pressing the key once: it listens until the talking stops, and goes on by itself", async () => {
    await listenTo("press");
    assert.deepEqual([saved().listening, saved().hold], ["key", false]);
    await down();
    await until("it does not listen", async () => (await states()).at(-1) === "listening");
    await sleep(1500);
    assert.equal((await states()).at(-1), "listening", "it did not wait for the first word");
    await talk(true);
    await sleep(1200);
    assert.equal((await states()).at(-1), "listening", "it stopped in the middle");
    await talk(false);
    await until("it did not notice the end", async () => (await states()).includes("thinking"), 25);
    assert.equal(await main("watching.length"), 0);
  });
  await step("a key the Mac doesn't show still works, by listening until the talking stops", async () => {
    await listenTo("hold");
    await until("it is still busy", async () => (await main("win().isVisible()")) && !(await shows("one second")), 100);
    await sleep(500);
    await down();
    await until("it does not listen", async () => (await states()).at(-1) === "listening");
    await main(`watching[0].letGo("unseen")`);
    await sleep(500);
    await talk(true);
    await sleep(700);
    await talk(false);
    await until("it did not notice the end", async () => (await states()).includes("thinking"), 25);
  });
  await step("one press and nobody talks: it stops by itself, without a complaint", async () => {
    await listenTo("press");
    await sleep(1000);
    await down();
    await until("it does not listen", async () => (await states()).at(-1) === "listening");
    await until("it listens for ever", async () => (await states()).at(-1) === "idle", 100);
    assert.equal((await states()).includes("thinking"), false);
  });
  await step("it quits by command and leaves no socket behind", async () => {
    const gone = new Promise((resolve) => app.once("exit", resolve));
    execFileSync(process.execPath, ["bin/rightu.mjs", "quit"], { env: { ...process.env, RIGHTU_SOCKET: join(home, "r.sock") } });
    assert.equal(await Promise.race([gone, sleep(5000).then(() => "still running")]), 0);
  });
} catch (error) {
  failed = true;
  console.error(`WRONG: ${doing}: ${error.message}`);
  // On the build's own page, which can be read without signing in.
  if (process.env.GITHUB_ACTIONS) console.log(`::error::${doing}: ${error.message.replace(/\s+/g, " ").slice(0, 600)}`);
} finally {
  app.kill();
  await sleep(500);
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(failed ? 1 : 0);
