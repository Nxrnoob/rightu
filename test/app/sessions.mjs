// Starts the real app with a pretend OpenCode that has many sessions, and uses the hidden ones and the pins with the mouse.
//   node build.mjs && node test/app/sessions.mjs [folder for pictures]
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const pictures = process.argv[2];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const home = mkdtempSync(join(tmpdir(), "rightu-sessions-"));

// --- The pretend OpenCode ---

const PROJECT = "/work/shop";
const now = Date.now();
/** The latest first: "Work 1" is the newest. All of them work, but the last one, which is days old. Without a pin it is not shown at all. */
const sessions = Array.from({ length: 14 }, (_, i) => {
  const at = now - (i === 13 ? 72 * 3_600_000 : (i + 1) * 60_000);
  return { id: `ses_${i + 1}`, projectID: "p", cost: 0, model: { id: "m", providerID: "opencode", variant: "default" }, outcome: "succeeded", title: `Work ${i + 1}`, permissions: [], location: { directory: PROJECT }, time: { created: at - 1000, updated: at, busy: at - 900, idle: at } };
});
const answers = { "/api/project": [{ id: "p", canonical: PROJECT, vcs: "git", time: { created: now, updated: now, active: now }, sandboxes: [] }], "/api/session/active": { data: Object.fromEntries(sessions.slice(0, 13).map(({ id }) => [id, {}])) }, "/api/session": { data: sessions, cursor: {} } };
const openCode = createServer((request, response) => {
  const path = new URL(request.url, "http://x").pathname;
  if (path === "/api/event") {
    response.writeHead(200, { "content-type": "text/event-stream" });
    return void response.write(`data: ${JSON.stringify({ id: "e", type: "server.connected", data: { stream: "s" } })}\n\n`);
  }
  response.writeHead(200, { "content-type": "application/json" });
  response.end(JSON.stringify(answers[path] ?? { location: { directory: PROJECT }, data: [], cursor: {} }));
});
await new Promise((resolve) => openCode.listen(0, "127.0.0.1", resolve));

// --- The app ---

writeFileSync(join(home, "config.json"), JSON.stringify({ listening: "key", shortcut: null, micKey: null, keepLog: false, defaultAgent: "opencode", t3code: { enabled: false, home: join(home, "t3") }, opencode: { enabled: true, url: `http://127.0.0.1:${openCode.address().port}`, username: "opencode" } }));
writeFileSync(
  join(home, "hook.cjs"),
  `const electron = require("electron");
  electron.systemPreferences.askForMediaAccess = async () => true;
  electron.systemPreferences.getMediaAccessStatus = () => "granted";
  let shown = null;
  electron.Menu.prototype.popup = function () { shown = this; };
  const win = () => electron.BrowserWindow.getAllWindows()[0];
  const mouse = (type, x, y, more) => { const at = win().getBounds(); win().webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), globalX: Math.round(at.x + x), globalY: Math.round(at.y + y), button: "left", clickCount: 1, ...more }); };
  process.on("message", async ({ id, code }) => {
    try { process.send({ id, value: await eval(code) }); } catch (error) { process.send({ id, error: String(error) }); }
  });`,
);
let app;
let ids = 0;
const waiting = new Map();
function start() {
  app = spawn(createRequire(import.meta.url)("electron"), ["-r", join(home, "hook.cjs"), "."], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, SARVAM_API_KEY: "sk_not_a_real_key", OPENCODE_SERVER_PASSWORD: "pretend", RIGHTU_HOME: home, RIGHTU_SOCKET: process.platform === "win32" ? "\\\\.\\pipe\\rightu-sessions-test" : join(home, "r.sock"), RIGHTU_DEBUG: "" },
    stdio: ["ignore", "inherit", "inherit", "ipc"],
  });
  app.on("message", ({ id, value, error }) => (error ? waiting.get(id).reject(new Error(error)) : waiting.get(id).resolve(value)));
}
const main = (code) => new Promise((resolve, reject) => (waiting.set(++ids, { resolve, reject }), app.send({ id: ids, code })));
const page = (code) => main(`win().webContents.executeJavaScript(${JSON.stringify(code)})`);
const until = async (what, check, tries = 40) => {
  for (let i = 0; i < tries; i++) {
    if (await check()) return;
    await sleep(75);
  }
  throw new Error(`${what}. On screen: ${await page("document.body.innerText.replace(/\\n+/g, ' / ')")}`);
};
const step = async (name, act) => (await act(), console.log(`ok: ${name}`));
const picture = async (name) => pictures && writeFileSync(join(pictures, `${name}.png`), Buffer.from(await main('win().webContents.capturePage().then((image) => image.toPNG().toString("base64"))'), "base64"));

const rect = (selector) => page(`(() => { const one = document.querySelector(${JSON.stringify(selector)}); if (!one) return null; const { x, y, width, height } = one.getBoundingClientRect(); return { x, y, width, height }; })()`);
const spot = async (selector, high = 0.5) => {
  const at = await rect(selector);
  assert.ok(at, `${selector} is not there`);
  return [at.x + at.width / 2, at.y + at.height * high];
};
const mouse = (type, [x, y], more = {}) => main(`mouse(${JSON.stringify(type)}, ${x}, ${y}, ${JSON.stringify(more)})`);
const tap = async (at) => (await mouse("mouseMove", at), await mouse("mouseDown", at), await mouse("mouseUp", at));
let mouseAt = [6, 60];
/** Moves like a hand does, over everything on the way. */
const glide = async (to, ms = 500) => {
  const from = mouseAt;
  const steps = Math.round(ms / 25);
  for (let i = 1; i <= steps; i++) {
    await mouse("mouseMove", from.map((one, axis) => one + ((to[axis] - one) * i) / steps));
    await sleep(20);
  }
  mouseAt = to;
};
const away = async () => (await glide([6, 60], 200), await sleep(900));
const standing = () => page("[...document.querySelectorAll('.session:not(.gone)')].sort((a, b) => b.style.zIndex - a.style.zIndex).map((one) => one.dataset.key.replace('opencode:ses_', ''))");
const listed = () => page("[...document.querySelectorAll('#about .entry .title')].map((one) => one.textContent.replace('Work ', ''))");
const key = (n) => `[data-key="opencode:ses_${n}"]`;
const pinIn = (n) => page(`(() => { const entry = [...document.querySelectorAll('#about .entry')].find((one) => one.querySelector('.title').textContent === 'Work ${n}'); entry.scrollIntoView({ block: 'nearest' }); const { x, y, width, height } = entry.querySelector('.pin').getBoundingClientRect(); return [x + width / 2, y + height / 2]; })()`);
const saved = () => JSON.parse(readFileSync(join(home, "config.json"), "utf8")).pinned;
const ready = async () => {
  await until("the app did not start", () => main("Boolean(win()) && !win().webContents.isLoading()").catch(() => false), 200);
  await main("win().webContents.setAudioMuted(true)");
  await until("the sessions are not there", async () => (await standing()).length === 4, 100);
  await sleep(600);
};

let failed = false;
try {
  start();
  await ready();

  await step("no bubble is cut off while the mouse is on it, behind one another and side by side", async () => {
    for (const row of [false, true]) {
      await page(`window.rightu.send("set", "row", ${row})`);
      await sleep(700);
      for (const one of (await standing()).slice(1)) {
        await glide(await spot(key(one), row ? 0.5 : 0.12), 150);
        for (let i = 0; i < 12; i++) {
          const { x, y, width } = await rect(key(one));
          assert.ok(y >= 0 && x >= 0 && x + width <= 400, `${row ? "side by side" : "stacked"}, Work ${one} is at ${x}, ${y}`);
          await sleep(40);
        }
        if (!row) await picture(`hover-${one}`);
      }
      await away();
    }
    await page('window.rightu.send("set", "row", false)');
    await sleep(700);
  });
  const hidden = async () => (await page("document.querySelector('.more').textContent"));
  await step("the hidden sessions stay while the mouse goes down to them, and all of them can be reached", async () => {
    // The latest is in front, three stand behind, and the old one is not shown.
    assert.equal(await hidden(), "+9");
    await glide(await spot(".more"), 200);
    await until("no list", async () => (await listed()).length === 9);
    await sleep(500);
    await picture("list");
    await glide(await spot("#about .entry"), 700);
    await sleep(900);
    assert.equal((await listed()).length, 9, "it closed on the way");
    const before = await listed();
    await mouse("mouseWheel", mouseAt, { deltaY: -2000, deltaX: 0 });
    await until("it does not scroll", async () => page("(() => { const list = document.querySelector('#about .list'); return list.scrollTop > 0 && list.scrollTop + list.clientHeight >= list.scrollHeight - 1; })()"));
    assert.deepEqual(await listed(), before);
    await away();
    assert.deepEqual(await listed(), [], "it stays when the mouse is gone");
  });
  await step("a click keeps the list open without the mouse, and another click closes it", async () => {
    await tap((mouseAt = await spot(".more")));
    await until("the button does not close it", async () => (await hidden()) === "×");
    await away();
    assert.equal((await listed()).length, 9);
    await tap((mouseAt = await spot(".more")));
    await until("it does not close", async () => (await listed()).length === 0);
    await mouse("mouseMove", mouseAt.map((one) => one + 2));
    await sleep(400);
    assert.deepEqual(await listed(), [], "it opens again by itself");
    await away();
  });
  await step("a click on a hidden session brings it to the front", async () => {
    await glide(await spot(".more"), 200);
    await until("no list", async () => (await listed()).length === 9);
    const [first] = await listed();
    await glide(await spot("#about .entry .open"), 500);
    await tap(mouseAt);
    await until("it is not in front", async () => (await standing())[0] === first);
    assert.deepEqual(await listed(), []);
    await away();
  });
  await step("a pinned session stays on screen, and no more can be pinned than there is room for", async () => {
    await tap((mouseAt = await spot(".more")));
    await until("no list", async () => (await listed()).length > 0);
    // The window has to grow first.
    await sleep(400);
    for (const one of ["9", "7", "12"]) {
      await tap((mouseAt = await pinIn(one)));
      await until(`Work ${one} is not on screen`, async () => (await standing()).includes(one));
    }
    assert.deepEqual(saved(), ["9", "7", "12"].map((one) => `opencode:ses_${one}`));
    assert.deepEqual((await standing()).slice(1), ["9", "7", "12"]);
    assert.ok(await page("[...document.querySelectorAll('#about .pin')].every((one) => one.disabled) && document.body.innerText.includes('3 sessions are pinned')"));
    await sleep(400);
    await picture("pinned");
    await tap((mouseAt = await spot(".more")));
    await away();
    assert.deepEqual((await standing()).slice(1), ["9", "7", "12"]);
  });
  await step("the bubble about a session can be reached, and unpins it", async () => {
    await glide(await spot(key(12), 0.12), 200);
    await until("nothing is shown", () => page("document.querySelector('#about .title')?.textContent === 'Work 12'"));
    await sleep(500);
    await picture("about");
    await glide(await spot("#about .pin"), 600);
    await tap(mouseAt);
    await until("it stays pinned", () => saved().length === 2);
    await away();
    assert.ok(!(await standing()).includes("12"));
  });
  await step("the right mouse button pins and unpins too", async () => {
    const one = (await standing())[3];
    const press = async (n) => {
      await main("shown = null");
      const at = await spot(key(n), 0.12);
      await mouse("mouseDown", at, { button: "right" });
      await mouse("mouseUp", at, { button: "right" });
      await until("no menu", () => main("Boolean(shown)"));
      const label = await main("shown.items[0].label");
      await main("void shown.items[0].click()");
      return label;
    };
    assert.equal(await press(one), "Pin this session");
    await until("it was not pinned", () => saved().at(-1) === `opencode:ses_${one}`);
    assert.equal(await press(one), "Unpin this session");
    await until("it was not unpinned", () => saved().length === 2);
  });
  await step("pins are still there after a restart, also for a session that is days old", async () => {
    app.kill();
    await new Promise((resolve) => app.once("exit", resolve));
    const config = JSON.parse(readFileSync(join(home, "config.json"), "utf8"));
    writeFileSync(join(home, "config.json"), JSON.stringify({ ...config, pinned: [...config.pinned, "opencode:ses_14"] }));
    start();
    await ready();
    assert.deepEqual((await standing()).slice(1), ["9", "7", "14"]);
  });
} catch (error) {
  failed = true;
  console.error(`WRONG: ${error.stack}`);
  await picture("wrong").catch(() => {});
} finally {
  app.kill();
  openCode.closeAllConnections();
  openCode.close();
  await sleep(400);
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(failed ? 1 : 0);
