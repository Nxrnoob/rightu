// Starts the real app with pretend sessions and uses the bubbles with the mouse: hover, tap, hold, drag and answer.
//   node build.mjs && node test/app/bubbles.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const home = mkdtempSync(join(tmpdir(), "rightu-bubbles-"));
writeFileSync(join(home, "config.json"), JSON.stringify({ listening: "key", muted: true, shortcut: null, micKey: null, keepLog: false, t3code: { enabled: false, home: join(home, "t3") }, opencode: { enabled: false } }));
writeFileSync(
  join(home, "hook.cjs"),
  `const electron = require("electron");
  electron.systemPreferences.askForMediaAccess = async () => true;
  electron.systemPreferences.getMediaAccessStatus = () => "granted";
  const win = () => electron.BrowserWindow.getAllWindows()[0];
  const got = [];
  const listen = () => {
    // The app itself must not answer these, or its own state would replace the pretend one.
    for (const name of ["press", "release", "focus", "approve", "pick", "playing"]) electron.ipcMain.removeAllListeners(name);
    for (const name of ["press", "release", "focus", "approve", "pick", "playing", "solid", "dragStart"]) electron.ipcMain.on(name, (_event, ...args) => got.push([name, ...args]));
  };
  const mouse = (type, x, y, more) => { const at = win().getBounds(); const size = win().webContents.getZoomFactor(); x *= size; y *= size; win().webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), globalX: Math.round(at.x + x), globalY: Math.round(at.y + y), button: "left", clickCount: 1, ...more }); };
  process.on("message", async ({ id, code }) => {
    try { process.send({ id, value: await eval(code) }); } catch (error) { process.send({ id, error: String(error) }); }
  });`,
);
const app = spawn(createRequire(import.meta.url)("electron"), ["-r", join(home, "hook.cjs"), "."], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, SARVAM_API_KEY: "sk_not_a_real_key", RIGHTU_HOME: home, RIGHTU_SOCKET: process.platform === "win32" ? "\\\\.\\pipe\\rightu-bubbles-test" : join(home, "r.sock"), RIGHTU_DEBUG: "" },
  stdio: ["ignore", "inherit", "inherit", "ipc"],
});
let ids = 0;
const waiting = new Map();
app.on("message", ({ id, value, error }) => (error ? waiting.get(id).reject(new Error(error)) : waiting.get(id).resolve(value)));
const main = (code) => new Promise((resolve, reject) => (waiting.set(++ids, { resolve, reject }), app.send({ id: ids, code })));
const page = (code) => main(`win().webContents.executeJavaScript(${JSON.stringify(code)})`);
const until = async (what, check, tries = 40) => {
  for (let i = 0; i < tries; i++) {
    if (await check()) return;
    await sleep(75);
  }
  throw new Error(`${what}. On screen: ${await page("document.body.innerText.replace(/\\n+/g, ' / ')")}. Sent: ${JSON.stringify(await main("got"))}`);
};
const shows = (text) => page(`document.body.innerText.includes(${JSON.stringify(text)})`);
/** A visible spot of an element. Of a bubble that stands behind, only the top can be seen. */
const spot = (selector, top = false) => page(`(() => { const { x, y, width, height } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [x + width / 2, y + (${top} ? height * 0.2 : height / 2)]; })()`);
const mouse = (type, [x, y], more = {}) => main(`mouse(${JSON.stringify(type)}, ${x}, ${y}, ${JSON.stringify(more)})`);
const sent = async (name) => (await main("got")).filter(([one]) => one === name);
const forget = () => main("got.splice(0).length");
let doing = "starting";
const step = async (name, act) => ((doing = name), await forget(), await act(), console.log(`ok: ${name}`));

const thread = (key, title, from, status, content, focused = false) => ({ key, title, app: "T3 Code", project: "rightu", status, focused, from, content, at: Date.now() });
const threads = [thread("a", "Login options", "claude", "finished", "The login page works.", true), thread("b", "Payments", "gemini", "running", "Moving the invoice code.")];
const base = { state: "idle", hearing: false, muted: false, heard: "", said: "", sent: null, card: null, threads, connections: [{ agent: "t3code", label: "T3 Code", up: true }], problem: null };
const view = (more = {}) => main(`win().webContents.send("view", ${JSON.stringify({ ...base, ...more })})`);

let failed = false;
try {
  await until("the app did not start", () => main("Boolean(win()) && !win().webContents.isLoading()").catch(() => false), 200);
  await sleep(600);
  await main("listen(); win().webContents.setAudioMuted(true)");
  await view();
  await until("the sessions are not there", async () => (await page("document.querySelectorAll('.session:not(.gone)').length")) === 2);
  await sleep(500);
  const empty = [6, 100];

  await step("clicks beside the bubbles go to the app behind", async () => {
    await mouse("mouseMove", await spot(".front"));
    await until("the bubble can't be clicked", async () => (await sent("solid")).at(-1)?.[1] === true);
    await mouse("mouseMove", empty);
    await until("the empty part takes clicks", async () => (await sent("solid")).at(-1)?.[1] === false);
  });
  await step("hovering a session behind shows what it is and how it is doing", async () => {
    await mouse("mouseMove", await spot('[data-key="b"]', true));
    await until("nothing is shown", async () => (await shows("Payments")) && (await shows("Moving the invoice code.")) && (await shows("working")));
    await mouse("mouseMove", empty);
    await until("it stays", async () => !(await shows("Payments")));
  });
  await step("a tap brings a session to the front", async () => {
    const at = await spot('[data-key="b"]', true);
    await mouse("mouseDown", at);
    await mouse("mouseUp", at);
    await until("it was not asked for", async () => (await sent("focus"))[0]?.[1] === "b");
    await view({ threads: threads.map((one) => ({ ...one, focused: one.key === "b" })) });
    await until("it stays behind", () => page("document.querySelector('.front').dataset.key === 'b'"));
    await view();
    await sleep(500);
  });
  await step("holding the one in front talks", async () => {
    const at = await spot(".front");
    await mouse("mouseDown", at);
    await until("it did not start", async () => (await sent("press")).length === 1);
    assert.equal((await sent("release")).length, 0);
    await mouse("mouseUp", at);
    await until("it did not stop", async () => (await sent("release")).length === 1);
    await view();
  });
  await step("dragging moves it, and does not talk", async () => {
    const before = await main("win().getBounds()");
    const [x, y] = await spot(".front");
    await mouse("mouseDown", [x, y]);
    for (const by of [10, 30, 60]) {
      await main(`win().webContents.sendInputEvent({ type: "mouseMove", x: ${Math.round(x)}, y: ${Math.round(y)}, globalX: ${Math.round(before.x + x - by)}, globalY: ${Math.round(before.y + y + by)}, button: "left", modifiers: ["leftButtonDown"] })`);
      await sleep(40);
    }
    await until("it did not move", async () => {
      const now = await main("win().getBounds()");
      return now.x === before.x - 60 && now.y === before.y + 60;
    });
    await mouse("mouseUp", [x, y]);
    assert.deepEqual([await sent("press"), (await sent("dragStart")).length], [[], 1]);
  });
  const standing = () => page("[...document.querySelectorAll('.session:not(.gone)')].sort((a, b) => b.style.zIndex - a.style.zIndex).map((one) => one.dataset.key)");
  const stands = (...keys) => until(`not ${keys} on screen`, async () => JSON.stringify(await standing()) === JSON.stringify(keys));
  const tapOn = async (key, top) => {
    await sleep(500);
    const at = await spot(`[data-key="${key}"]`, top);
    await mouse("mouseDown", at);
    await mouse("mouseUp", at);
  };
  const some = (...all) => view({ threads: all.map(([key, status, focused]) => thread(key, `Work ${key}`, "claude", status, "", focused)) });
  await step("only sessions that work are shown, and the most recent when none does", async () => {
    await some(["w", "running"], ["x", "finished"], ["y", "finished"], ["z", "idle"]);
    await stands("w");
    await some(["x", "finished"], ["y", "finished"], ["z", "idle"]);
    await stands("x");
  });
  await step("an update behind disappears when it is clicked, and the one in front stays", async () => {
    await some(["p", "running", true], ["q", "running"]);
    await some(["p", "running", true], ["q", "finished"]);
    await stands("p", "q");
    await tapOn("q", true);
    await stands("p");
    assert.deepEqual(await sent("focus"), []);
  });
  await step("an update in front disappears too, and what is said next goes to the one that takes its place", async () => {
    await some(["p", "running", true], ["r", "running"]);
    await some(["r", "running"], ["p", "finished", true]);
    await stands("p", "r");
    await tapOn("p");
    await until("the next one was not asked for", async () => JSON.stringify(await sent("focus")) === JSON.stringify([["focus", "r"]]));
    assert.equal((await sent("press")).length, 1, "it does not make Rightu quiet");
    await some(["r", "running", true], ["p", "finished"]);
    await stands("r");
  });
  await step("the last one stays when it is clicked", async () => {
    await some(["r", "finished", true], ["p", "finished"]);
    await stands("r");
    await tapOn("r");
    await sleep(500);
    assert.deepEqual([await standing(), await sent("focus")], [["r"], []]);
    await view();
    await stands("a", "b");
    await sleep(500);
  });
  const choose = (name, value) => page(`(() => { const row = [...document.querySelectorAll("#settings .row")].find((one) => one.innerText.startsWith(${JSON.stringify(name)})); const select = row.querySelector("select"); select.value = ${JSON.stringify(value)}; select.dispatchEvent(new Event("change")); })()`);
  const settings = () => page("document.getElementById('gear').click()");
  const saved = () => JSON.parse(readFileSync(join(home, "config.json"), "utf8"));
  const bounds = () => main("win().getBounds()");
  const middle = ({ x, width }) => x + width / 2;
  /** What is seen of the bubbles, the settings button and the count must not be cut off by the window. */
  const cutOff = () => page(`[...document.querySelectorAll(".session, #gear, .more:not([hidden])")].map((one) => [one.dataset.key ?? one.id, one.getBoundingClientRect()]).filter(([, r]) => r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight).map(([name, r]) => name + " " + Math.round(r.left) + " to " + Math.round(r.right))`);
  /** Bubbles whose head is not painted. Its middle, a little below the top, must be solid. */
  const headless = () => page(`[...document.querySelectorAll(".session:not(.gone)")].filter((one) => { const canvas = one.querySelector("canvas"); return canvas.getContext("2d").getImageData(canvas.width / 2, Math.round(canvas.height * 0.29), 1, 1).data[3] < 250; }).map((one) => one.dataset.key)`);
  const area = await main("electron.screen.getPrimaryDisplay().workArea");
  for (const size of [1.5, 0.8, 1]) {
    await step(`at ${size * 100}% it stays in place, fits on the screen, and the mouse still works`, async () => {
      await main(`win().setPosition(${area.x + 300}, ${area.y + 60})`);
      const before = await bounds();
      await settings();
      await choose("Size", String(size));
      await until("it has the wrong size", async () => Math.abs((await bounds()).width - 400 * size) <= 1 && (await main("win().webContents.getZoomFactor()")).toFixed(2) === size.toFixed(2));
      assert.equal(saved().size, size);
      await sleep(400);
      const open = await bounds();
      assert.ok(Math.abs(middle(open) - middle(before)) <= 1, `the middle went from ${middle(before)} to ${middle(open)}`);
      assert.ok(open.y >= area.y && open.y + open.height <= area.y + area.height, `it goes from ${open.y} to ${open.y + open.height}, and the screen from ${area.y} to ${area.y + area.height}`);
      const last = await page("(() => { const all = document.getElementById('settings'); all.scrollTop = 9999; const r = all.lastElementChild.getBoundingClientRect(); return [r.bottom, innerHeight]; })()");
      assert.ok(last[0] <= last[1], `the last setting ends at ${last[0]}, and the window at ${last[1]}`);
      await settings();
      await sleep(400);
      assert.deepEqual(await cutOff(), []);
      assert.deepEqual(await headless(), [], "a head is cut off");
      await forget();
      const from = await bounds();
      const at = await spot(".front");
      await mouse("mouseDown", at);
      for (const by of [10, 30, 60]) {
        await main(`win().webContents.sendInputEvent({ type: "mouseMove", x: ${Math.round(at[0] * size)}, y: ${Math.round(at[1] * size)}, globalX: ${Math.round(from.x + at[0] * size + by)}, globalY: ${Math.round(from.y + at[1] * size + by)}, button: "left", modifiers: ["leftButtonDown"] })`);
        await sleep(40);
      }
      await sleep(150);
      await mouse("mouseUp", at);
      const now = await bounds();
      assert.deepEqual([now.x - from.x, now.y - from.y], [60, 60], "it does not follow the mouse");
    });
  }
  await step("side by side, every session can be seen and tapped, also in a corner of the screen", async () => {
    const many = [threads[0], ...["b", "c", "d", "e"].map((key) => thread(key, `Work ${key}`, "gemini", "running", "Busy."))];
    await view({ threads: many });
    await settings();
    await choose("Sessions", "row");
    await settings();
    await until("it was not saved", () => saved().row === true);
    await view({ threads: many });
    await mouse("mouseMove", empty);
    await sleep(700);
    assert.deepEqual(await cutOff(), []);
    const order = await page("[...document.querySelectorAll('.session:not(.gone)')].map((one) => [one.dataset.key, one.getBoundingClientRect()]).sort((a, b) => a[1].x - b[1].x).map(([key, r]) => [key, Math.round(r.bottom)])");
    assert.deepEqual(order.map(([key]) => key), ["d", "c", "b", "a"]);
    assert.equal(new Set(order.map(([, bottom]) => bottom)).size, 1, "they do not stand on one line");
    const at = await spot('[data-key="d"]');
    await mouse("mouseDown", at);
    await mouse("mouseUp", at);
    await until("it was not asked for", async () => (await sent("focus"))[0]?.[1] === "d");
    // Dragged far past the right side, the one in front must still be there to drag back.
    await main(`win().webContents.send("view", ${JSON.stringify({ ...base, threads: many })})`);
    const from = await bounds();
    const front = await spot(".front");
    await mouse("mouseDown", front);
    for (const by of [20, 4000]) {
      await main(`win().webContents.sendInputEvent({ type: "mouseMove", x: ${Math.round(front[0])}, y: ${Math.round(front[1])}, globalX: ${Math.round(from.x + front[0] + by)}, globalY: ${Math.round(from.y + front[1])}, button: "left", modifiers: ["leftButtonDown"] })`);
      await sleep(60);
    }
    await mouse("mouseUp", front);
    const right = (await bounds()).x + (await page("document.querySelector('.front').getBoundingClientRect().right"));
    assert.ok(right <= area.x + area.width + 1, `it ends at ${right}, and the screen at ${area.x + area.width}`);
    await settings();
    await choose("Sessions", "");
    await settings();
    await main(`win().setPosition(${area.x + 300}, ${area.y + 60})`);
    await view();
    await until("they do not stand behind one another again", () => saved().row === false);
    await sleep(500);
  });
  await step("a permission is answered on the right, but not in the first moment", async () => {
    const pending = { kind: "approval", id: "p1", title: "Run a command", detail: "npm test", always: { scope: "thread", covers: [] } };
    await view({ card: { thread: { key: "b", title: "Payments", app: "T3 Code", project: "rightu" }, pending, question: null } });
    await until("it is not asked", () => shows("Run a command?"));
    const tap = async () => (await mouse("mouseDown", await spot(".choice.yes")), await mouse("mouseUp", await spot(".choice.yes")));
    await tap();
    await sleep(100);
    assert.deepEqual(await sent("approve"), [], "a click meant for something else counted");
    await sleep(800);
    await tap();
    await until("the answer was not sent", async () => JSON.stringify(await sent("approve")) === JSON.stringify([["approve", "b", "p1", true]]));
    const [question, answer] = await page("[document.querySelector('#ask .bubble'), document.querySelector('.choice.yes')].map((one) => one.getBoundingClientRect().right)");
    assert.ok(answer > question);
  });
  await step("while both talk, Rightu is on the left and the user below it on the right", async () => {
    await view({ state: "speaking", hearing: true, said: "The login page is done, and it works with Google and with a phone number.", heard: "wait, also add email" });
    await sleep(700);
    const [said, heard] = await page("['said', 'heard'].map((kind) => { const { left, right, top } = document.querySelector('.pill.' + kind).getBoundingClientRect(); return { left, right, top }; })");
    assert.ok(said.left < heard.left && said.right < heard.right && said.top < heard.top, JSON.stringify([said, heard]));
  });
  await step("hovering the line shows all of it", async () => {
    const height = () => page("document.querySelector('.pill.said').offsetHeight");
    const small = await height();
    await mouse("mouseMove", await spot(".pill.said"));
    await until("it did not open", async () => (await height()) > small + 15);
    await mouse("mouseMove", empty);
    await until("it did not close", async () => (await height()) === small);
  });
  await step("speech is decoded as it comes, and a late piece makes a pause but loses nothing", async () => {
    const mp3 = readFileSync(new URL("speech.mp3", import.meta.url));
    const frame = 192; // 64 kbit/s, 24 ms each
    const count = Math.floor(mp3.length / frame);
    const play = (from, to, line) => main(`win().webContents.send("audio", Buffer.from(${JSON.stringify(mp3.subarray(from * frame, to * frame).toString("base64"))}, "base64"), ${JSON.stringify(line)})`);
    const line = { id: 1, text: "This is only a tone.", first: true };
    await play(0, 20, line);
    await play(20, 40, line);
    await until("nothing plays", async () => (await sent("playing")).length === 2);
    const [, left, gap] = (await sent("playing"))[1];
    assert.ok(left > 900 && left < 1200 && gap === 0, `${left} ms left, silent for ${gap} ms`);
    await sleep(1600);
    await play(40, count, line);
    await until("the late piece is lost", async () => (await sent("playing")).length === 3);
    const [, rest, late] = (await sent("playing"))[2];
    assert.ok(late > 300 && late < 1500, `silent for ${late} ms`);
    assert.ok(rest > (count - 40) * 24 + 350, `${rest} ms left`);
    await main('win().webContents.send("hush")');
    // Sound of the next sentence can be here long before its turn. The text must not run ahead to it.
    await view({ state: "speaking", said: "One two three four. Five six seven eight." });
    await play(0, count, { id: 5, text: "One two three four.", first: true });
    await play(0, 40, { id: 6, text: "Five six seven eight." });
    await main('win().webContents.send("lineEnd", 5)');
    await sleep(900);
    const now = () => page("document.querySelector('.pill.said .pill-now')?.textContent");
    assert.match(await now(), /One|two/);
    await until("the text stands still", async () => /three|four/.test(await now()));
    await main('win().webContents.send("hush"); got.length = 3');
    await play(0, 40, { ...line, id: 7 });
    await until("after it was hushed, it stays quiet", async () => (await sent("playing")).length === 4);
    await main('win().webContents.send("hush")');
  });
  await step("voices are chosen in the settings, one after the other, and for each language", async () => {
    await view();
    const click = async (selector) => (await mouse("mouseDown", await spot(selector)), await mouse("mouseUp", await spot(selector)));
    const chosen = () => page("document.querySelector('.voices')?.value");
    const saved = () => JSON.parse(readFileSync(join(home, "config.json"), "utf8"));
    await mouse("mouseMove", await spot(".front"));
    await click("#gear");
    await until("there is no list of voices", async () => (await chosen()) === "simran_enhi_companion");
    await sleep(400); // It is still growing, and a click would miss.
    assert.equal(await page("document.querySelectorAll('.voices option').length"), 191);
    const next = await page("(() => { const { options, selectedIndex } = document.querySelector('.voices'); return options[(selectedIndex + 1) % options.length].value; })()");
    await click('[aria-label="Next voice"]');
    await until("the next voice was not chosen", async () => (await chosen()) === next && saved().voice === next);
    assert.equal(await page("document.activeElement.ariaLabel"), "Next voice", "the keyboard lost its place");
    await click('[aria-label="Voice before"]');
    await until("it did not go back", async () => (await chosen()) === "simran_enhi_companion" && saved().voice === "simran_enhi_companion");
    await page("(() => { const list = [...document.querySelectorAll('#settings select')].find((one) => [...one.options].some(({ value }) => value === 'ta-IN')); list.value = 'ta-IN'; list.dispatchEvent(new Event('change')); })()");
    await until("the Tamil voices are not there", async () => (await chosen()) === "nila_ta_customer");
    await click('[aria-label="Next voice"]');
    await until("the Tamil voice was not saved", async () => saved().voices["ta-IN"] === "senthil_ta_documentary" && saved().voice === "simran_enhi_companion");
    const { width, scroll } = await page("({ width: document.querySelector('#settings').clientWidth, scroll: document.querySelector('#settings').scrollWidth })");
    assert.ok(scroll <= width, "the settings are wider than their bubble");
    if (process.env.PICTURE) writeFileSync(process.env.PICTURE, Buffer.from(await main("win().webContents.capturePage().then((image) => image.toPNG().toString('base64'))"), "base64"));
    await click("#gear");
  });
  await step("on a small screen the settings fit, and the rest is reached by scrolling", async () => {
    const real = await page("screen.availHeight");
    const height = () => page("Math.ceil(document.getElementById('stage').getBoundingClientRect().height)");
    await page("Object.defineProperty(screen, 'availHeight', { configurable: true, get: () => window.room ?? 0 }), 0");
    try {
      await page("window.room = 2000, 0");
      await view();
      await mouse("mouseMove", await spot(".front"));
      await page("document.getElementById('gear').click()");
      await until("the settings did not open", () => shows("Talk key"));
      await sleep(400);
      const all = await height();
      await page(`window.room = ${all - 60}, 0`);
      // It is drawn again every second.
      await until("it is higher than the screen", async () => (await height()) <= all - 60);
      assert.ok(await page("(() => { const box = document.getElementById('settings'); box.scrollTop = 9999; const last = box.lastElementChild.getBoundingClientRect(); return last.bottom <= box.getBoundingClientRect().bottom + 1 && box.scrollTop > 0; })()"), "the last setting can't be reached");
      await page("window.room = 2000, 0");
      await until("it stayed small", async () => (await height()) === all);
      if (process.env.PICTURE_SMALL) {
        await page(`window.room = ${all - 60}, 0`);
        await sleep(1500);
        writeFileSync(process.env.PICTURE_SMALL, Buffer.from(await main("win().webContents.capturePage().then((image) => image.toPNG().toString('base64'))"), "base64"));
      }
      await page("document.getElementById('gear').click()");
    } finally {
      await page(`Object.defineProperty(screen, 'availHeight', { configurable: true, get: () => ${real} }), 0`);
      await view();
    }
  });
  const cost = async () => {
    await main("electron.app.getAppMetrics().length");
    await sleep(2500);
    return main("Math.round(electron.app.getAppMetrics().reduce((sum, one) => sum + one.cpu.percentCPUUsage, 0))");
  };
  await view();
  await sleep(500);
  const idle = await cost();
  await view({ state: "listening", hearing: true, heard: "add a login page" });
  console.log(`processor use, in % of one core: ${idle} at rest, ${await cost()} while listening`);
} catch (error) {
  failed = true;
  console.error(`WRONG: ${doing}: ${error.message}`);
  // On the build's own page, which can be read without signing in.
  if (process.env.GITHUB_ACTIONS) console.log(`::error::${doing}: ${error.message.replace(/\s+/g, " ").slice(0, 600)}`);
} finally {
  app.kill();
  await sleep(400);
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(failed ? 1 : 0);
