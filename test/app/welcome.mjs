// Starts the real app for the first time, with an empty folder, and goes through the introduction with the mouse.
//   node build.mjs && node test/app/welcome.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const home = mkdtempSync(join(tmpdir(), "rightu-welcome-"));
const windows = process.platform === "win32";
// A T3 Code that gives access but doesn't run. The real one of this computer is never used.
mkdirSync(join(home, ".t3", "bin"), { recursive: true });
writeFileSync(join(home, ".t3", "bin", "t3"), "#!/bin/sh\necho pretend-token\n");
chmodSync(join(home, ".t3", "bin", "t3"), 0o755);
writeFileSync(
  join(home, "hook.cjs"),
  `const electron = require("electron");
  electron.systemPreferences.askForMediaAccess = async () => true;
  electron.systemPreferences.getMediaAccessStatus = () => "granted";
  const win = () => electron.BrowserWindow.getAllWindows()[0];
  electron.shell.openExternal = async (url) => void opened.push(url);
  const opened = [];
  electron.safeStorage.isAsyncEncryptionAvailable = () => new Promise(() => {}); // The keychain asks the user something, and nobody answers.
  // Sarvam accepts every key here, and answers nothing else.
  globalThis.fetch = async (url) => (String(url).endsWith("/systemone") ? Response.json({ answers: { ok: { type: "noul", noul: 1 } } }) : new Response("{}", { status: 500 }));
  const mouse = (type, x, y, more) => { const at = win().getBounds(); win().webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), globalX: Math.round(at.x + x), globalY: Math.round(at.y + y), button: "left", clickCount: 1, ...more }); };
  process.on("message", async ({ id, code }) => {
    try { process.send({ id, value: await eval(code) }); } catch (error) { process.send({ id, error: String(error) }); }
  });`,
);
const app = spawn(createRequire(import.meta.url)("electron"), ["-r", join(home, "hook.cjs"), "."], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, HOME: home, USERPROFILE: home, XDG_STATE_HOME: join(home, "state"), OPENCODE_SERVER_PASSWORD: "", RIGHTU_T3_TOKEN: "", SARVAM_API_KEY: "", sarvam_key: "", RIGHTU_HOME: home, RIGHTU_SOCKET: windows ? "\\\\.\\pipe\\rightu-welcome-test" : join(home, "r.sock"), RIGHTU_DEBUG: "" },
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
  throw new Error(`${what}. On screen: ${await page("document.body.innerText.replace(/\\n+/g, ' / ')")}`);
};
const shows = (text) => page(`document.body.innerText.includes(${JSON.stringify(text)})`);
const spot = (selector) => page(`(() => { const { x, y, width, height } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [x + width / 2, y + height / 2]; })()`);
const mouse = (type, [x, y], more = {}) => main(`mouse(${JSON.stringify(type)}, ${x}, ${y}, ${JSON.stringify(more)})`);
const click = async (selector) => {
  await until(`${selector} is not there`, () => page(`Boolean(document.querySelector(${JSON.stringify(selector)}))`));
  await sleep(350); // It is still growing, and a click would miss.
  const at = await spot(selector);
  await mouse("mouseDown", at);
  await mouse("mouseUp", at);
};
const picture = async (name) => {
  if (!process.env.PICTURES) return;
  await sleep(500);
  writeFileSync(join(process.env.PICTURES, `${name}.png`), Buffer.from(await main("win().webContents.capturePage().then((image) => image.toPNG().toString('base64'))"), "base64"));
};
const practiceGone = async () => (await page(`document.querySelectorAll('[data-key="t3code:practice"]:not(.gone)').length`)) === 0;
const saved = () => JSON.parse(readFileSync(join(home, "config.json"), "utf8"));
let doing = "starting";
const step = async (name, act) => ((doing = name), await act(), console.log(`ok: ${name}`));


let failed = false;
try {
  await until("the app did not start", () => main("Boolean(win()) && !win().webContents.isLoading()").catch(() => false), 200);
  await main("win().webContents.setAudioMuted(true)");
  if (process.env.PICTURES) await page("document.body.style.background = '#d9dee7', 0");

  await step("it says what it is, and helps to get a key", async () => {
    await until("it does not say hello", () => shows("Hi, I'm Rightu."));
    await picture("1-key");
    await click("#setup .buttons .choice");
    await until("the page for keys did not open", async () => JSON.stringify(await main("opened")) === '["https://indus.sarvam.ai"]');
    await page("(() => { const field = document.querySelector('#setup input'); field.value = 'sk_not_a_real_key'; field.dispatchEvent(new Event('input')); })()");
    await click("#setup .buttons .send");
    await until("it stays at the key", () => shows("Which app do your agents run in?"));
  });
  await step("it shows which apps are there, and connects one", async () => {
    assert.ok(await shows("not found"), "OpenCode is not here");
    assert.ok(await shows("Later"));
    await picture("2-apps");
    if (windows) await page("window.rightu.send('welcome', 'listen')");
    else {
      await click("#setup .small");
      await until("it did not connect", async () => (await shows("not running")) && (await shows("Next")));
      await click("#setup .buttons .send");
    }
    await until("it stays at the apps", () => shows("When should I listen?"));
  });
  await step("the microphone stays off until the user has chosen", async () => {
    await page("window.rightu.send('press')");
    await sleep(300);
    assert.equal(await shows("listening"), false);
    await picture("3-listen");
    await click("#setup .way:nth-of-type(2)");
    await until("there is no practice", () => shows("Let's practice"));
    assert.equal(saved().listening, "key");
  });
  await step("a pretend agent asks, and gets an answer", async () => {
    await until("it does not ask", () => shows("npm test"));
    await picture("4-practice");
    await sleep(800);
    await click("#ask .choice.yes");
    await until("the practice does not end", () => shows("Things you can say"), 160);
    await until("an order would go to the pretend thread", practiceGone);
    await picture("5-done");
  });
  await step("then the real apps are back, and it doesn't come again", async () => {
    await click("#setup .buttons .send");
    await until("it is still there", async () => !(await shows("Things you can say")));
    assert.equal(saved().welcome, false);
  });
  await step("the settings can show it again", async () => {
    await main('win().webContents.send("settings")');
    await until("the settings did not open", () => shows("Introduction"));
    await picture("6-settings");
    await page("[...document.querySelectorAll('#settings .row')].find((row) => row.textContent.startsWith('Introduction')).querySelector('button').click()");
    await until("it did not start", () => shows("Which app do your agents run in?"));
    assert.equal(await shows("Talk key"), false);
  });
  await step("skipping the practice leaves nothing of it behind", async () => {
    await click("#setup .buttons .choice:last-child");
    await click("#setup .way:nth-of-type(2)");
    await until("there is no practice", () => shows("Let's practice"));
    await click("#setup .buttons .choice");
    await until("it did not skip", () => shows("Things you can say"));
    await sleep(1000);
    assert.equal(await shows("npm test"), false);
    assert.ok(await practiceGone());
    await click("#setup .buttons .send");
  });
  await step("connecting an app during the practice doesn't start it again, and it can be closed", async () => {
    await page("window.rightu.send('welcome', 'practice')");
    await until("it does not ask", () => shows("npm test"));
    await page("window.rightu.send('connectOpenCode', true)");
    await sleep(300);
    assert.ok(await shows("npm test"));
    await page("window.rightu.send('welcome', 'apps')");
    await until("it can't be closed", () => shows("Close"));
    await click("#setup .buttons .choice");
    await until("it is still there", async () => !(await shows("Which app do your agents run in?")));
  });
} catch (error) {
  failed = true;
  console.error(`WRONG: ${doing}: ${error.message}`);
  if (process.env.PICTURES) await picture("wrong").catch(() => {});
  // On the build's own page, which can be read without signing in.
  if (process.env.GITHUB_ACTIONS) console.log(`::error::${doing}: ${error.message.replace(/\s+/g, " ").slice(0, 600)}`);
} finally {
  app.kill();
  await sleep(400);
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(failed ? 1 : 0);
