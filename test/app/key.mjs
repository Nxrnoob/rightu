// Starts the real app without a key, and adds one the way a person does: with Paste, with the keyboard,
// and with a key that is wrong. Runs on GitHub's Mac and Windows with every build.
//   node build.mjs && node test/app/key.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FAKE = "sk_not_a_real_key_1234567890";
const mac = process.platform === "darwin";
/** Shown on the build's own page, which everybody can read. */
const tell = (line) => console.log(process.env.GITHUB_ACTIONS ? `::notice::${process.platform}: ${line}` : line);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const home = mkdtempSync(join(tmpdir(), "rightu-key-"));
mkdirSync(join(home, "run"));
writeFileSync(join(home, "config.json"), JSON.stringify({ listening: "key", t3code: { enabled: false, home: "/nonexistent" }, opencode: { enabled: false } }));
const copy = (text) => execFileSync(mac ? "pbcopy" : process.platform === "win32" ? "clip" : "wl-copy", { input: text, timeout: 5000, stdio: ["pipe", "ignore", "ignore"] });
const readClipboard = () => execFileSync("pbpaste", { timeout: 5000, stdio: ["ignore", "pipe", "ignore"] }).toString();

const electron = createRequire(import.meta.url)("electron");
const app = spawn(electron, [".", "--remote-debugging-port=9378"], { env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, SARVAM_API_KEY: "", sarvam_key: "", RIGHTU_HOME: home, RIGHTU_SOCKET: process.platform === "win32" ? "\\\\.\\pipe\\rightu-key-test" : join(home, "run", "r.sock") }, stdio: "inherit" });
let failed = false;
let savedClipboard = null;
try {
  let page;
  for (let i = 0; i < 100 && !page; i++) {
    page = await fetch("http://127.0.0.1:9378/json").then((r) => r.json()).then((list) => list.find((one) => one.type === "page")).catch(() => null);
    if (!page) await sleep(300);
  }
  assert.ok(page, "the app did not start");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve) => (ws.onopen = resolve));
  let id = 0;
  const waiting = new Map();
  ws.onmessage = ({ data }) => (({ id: one, result }) => waiting.get(one)?.(result))(JSON.parse(data));
  const cdp = (method, params = {}) => new Promise((resolve) => (waiting.set(++id, resolve), ws.send(JSON.stringify({ id, method, params }))));
  const run = async (expression) => (await cdp("Runtime.evaluate", { expression, returnByValue: true })).result.value;
  const until = async (what, expression) => {
    for (let i = 0; i < 50; i++) {
      if (await run(expression)) return;
      await sleep(200);
    }
    throw new Error(`${what}. On screen: ${await run("document.body.innerText.replace(/\\n+/g, ' / ')")}`);
  };
  const field = "document.querySelector('input[type=password]')";
  const press = (label) => run(`[...document.querySelectorAll("button")].find((one) => one.textContent === ${JSON.stringify(label)}).click()`);
  const clear = () => run(`(${field}.value = "", ${field}.dispatchEvent(new Event("input")))`);

  await until("there is no key field", `Boolean(${field})`);
  await sleep(1000);
  tell(`window has the keyboard: ${await run("document.hasFocus()")}, cursor in the field: ${await run(`document.activeElement === ${field}`)}`);

  // Straight to the widget, so this works on every system and needs no permission.
  await run(`${field}.focus()`);
  await clear();
  for (const key of "abc") {
    await cdp("Input.dispatchKeyEvent", { type: "keyDown", key, text: key });
    await cdp("Input.dispatchKeyEvent", { type: "keyUp", key });
  }
  assert.equal(await run(`${field}.value`), "abc", "nothing can be typed in the key field");
  await clear();
  console.log("ok: typing");

  if (mac) { try { savedClipboard = readClipboard(); } catch { savedClipboard = null; } }
  copy(`SARVAM_API_KEY="${FAKE}"`);
  await press("Paste");
  await until("Paste did nothing", `${field}.value.includes("${FAKE}")`);
  console.log("ok: the Paste button");

  if (mac) {
    // Type only when Rightu really has the keyboard, or the keys would land in whatever app is open.
    const hasFocus = await run("document.hasFocus()");
    const fieldFocused = await run(`document.activeElement === ${field}`);
    if (hasFocus && fieldFocused) {
      copy(FAKE);
      await clear();
      try {
        execFileSync("osascript", ["-e", 'tell application "System Events" to keystroke "v" using command down'], { timeout: 15_000, stdio: "pipe" });
        await sleep(1000);
        tell(`Cmd+V: ${(await run(`${field}.value`)) === FAKE ? "ok" : "did NOT arrive"}`);
        await clear();
        execFileSync("osascript", ["-e", 'tell application "System Events" to keystroke "abc"'], { timeout: 15_000, stdio: "pipe" });
        await sleep(1000);
        tell(`typing: ${(await run(`${field}.value`)) === "abc" ? "ok" : "did NOT arrive"}`);
      } catch (error) {
        tell(`the keyboard can't be tried on this Mac: ${String(error.stderr ?? error).trim().slice(0, 200)}`);
      }
    } else {
      tell(`skipped Cmd+V and typing: the key field does not have the keyboard (window ${hasFocus}, field ${fieldFocused}), so nothing was typed into another app`);
    }
    await clear();
    await press("Paste");
    await until("Paste did nothing", `${field}.value.includes("${FAKE}")`);
  }

  await press("Save");
  await until("a wrong key is not reported", `document.body.innerText.includes("did not accept this key")`);
  assert.ok(await run(`${field}.value.length > 0`), "what was typed is gone");
  console.log("ok: a wrong key is reported, and stays in the field");
} catch (error) {
  failed = true;
  console.error(`WRONG: ${error.message}`);
} finally {
  app.kill();
  await sleep(1000);
  if (savedClipboard !== null) { try { copy(savedClipboard); } catch { /* the clipboard could not be put back */ } }
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(failed ? 1 : 0);
