// Starts the packaged app the way somebody does who downloaded it: with an empty folder and without a key.
//   npm run pack && node test/app/packed.mjs [the file to start]
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const release = join(import.meta.dirname, "..", "..", "release");
const places = {
  darwin: [`mac-${process.arch}/Rightu.app/Contents/MacOS/rightu`, `mac-${process.arch}/Rightu.app/Contents/MacOS/Rightu`, "mac/Rightu.app/Contents/MacOS/rightu", "mac/Rightu.app/Contents/MacOS/Rightu"],
  win32: ["win-unpacked/rightu.exe", "win-unpacked/Rightu.exe"],
  linux: ["linux-unpacked/rightu"],
}[process.platform].map((name) => join(release, name));
const binary = process.argv[2] ?? places.find(existsSync);
const home = mkdtempSync(join(tmpdir(), "rightu-packed-"));
mkdirSync(join(home, "run"));
const env = { ...process.env, HOME: home, USERPROFILE: home, XDG_STATE_HOME: join(home, "state"), SARVAM_API_KEY: "", sarvam_key: "", RIGHTU_HOME: home, RIGHTU_SOCKET: process.platform === "win32" ? "\\\\.\\pipe\\rightu-packed-test" : join(home, "run", "r.sock") };
let app;
let failed = false;
try {
  assert.ok(binary, `there is no app at ${places.join(" or ")}`);
  app = spawn(binary, ["--remote-debugging-port=9381", ...(process.platform === "linux" ? ["--no-sandbox"] : [])], { env, stdio: "inherit" });
  let page;
  for (let i = 0; i < 100 && !page; i++) {
    page = await fetch("http://127.0.0.1:9381/json").then((r) => r.json()).then((list) => list.find((one) => one.type === "page")).catch(() => null);
    if (!page) await sleep(300);
  }
  assert.ok(page, "the app did not start");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve) => (ws.onopen = resolve));
  let id = 0;
  const waiting = new Map();
  ws.onmessage = ({ data }) => (({ id: one, result }) => waiting.get(one)?.(result))(JSON.parse(data));
  const run = (expression) => new Promise((resolve) => (waiting.set(++id, ({ result }) => resolve(result.value)), ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, returnByValue: true } }))));
  const until = async (what, text) => {
    for (let i = 0; i < 75; i++) {
      if (await run(`document.body.innerText.includes(${JSON.stringify(text)})`)) return console.log(`ok: ${what}`);
      await sleep(200);
    }
    throw new Error(`not so: ${what}. On screen: ${await run("document.body.innerText.replace(/\\n+/g, ' / ')")}`);
  };
  await until("the introduction is there", "Hi, I'm Rightu.");
  await run(`(() => { const field = document.querySelector("#setup input"); field.value = "sk_not_a_real_key"; field.dispatchEvent(new Event("input")); [...document.querySelectorAll("button")].find((one) => one.textContent === "Save").click(); })()`);
  await until("it reaches Sarvam, which refuses a wrong key", "did not accept this key");
  // The command that comes with the app runs on the app's own Node. One AppImage file has no folder to look in.
  if (!process.argv[2]) {
    const resources = process.platform === "darwin" ? join(binary, "..", "..", "Resources") : join(binary, "..", "resources");
    const answer = (() => {
      try {
        return execFileSync(binary, [join(resources, "bin", "rightu.mjs"), "status"], { env: { ...env, ELECTRON_RUN_AS_NODE: "1" }, encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "pipe"] });
      } catch (error) {
        return `${error.stdout}${error.stderr}`;
      }
    })();
    assert.match(answer, /needs a Sarvam key/, `the command says: ${answer.slice(0, 300)}`);
    console.log("ok: its command reaches the app");
  }
} catch (error) {
  failed = true;
  console.error(`WRONG: ${error.message}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::error::the packaged app: ${error.message.replace(/\s+/g, " ").slice(0, 600)}`);
} finally {
  app?.kill();
  await sleep(1000);
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(failed ? 1 : 0);
