import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile as runFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { controlPath, serveControl } from "../src/core/control.ts";

const cli = fileURLToPath(new URL("../bin/rightu.mjs", import.meta.url));
const execFile = promisify(runFile);

test("on a Mac the socket lives in the app's own private folder", () => {
  const home = "/Users/alice";
  assert.equal(
    controlPath("darwin", { HOME: home }),
    path.join(home, "Library", "Application Support", "Rightu", "rightu.sock"),
  );
});

test("RIGHTU_SOCKET still wins on a Mac", () => {
  assert.equal(controlPath("darwin", { RIGHTU_SOCKET: "/tmp/custom.sock" }), "/tmp/custom.sock");
});

test("a Mac socket that would not fit 103 bytes uses a short fallback", () => {
  const long = path.join(os.tmpdir(), "x".repeat(90));
  const socket = controlPath("darwin", { HOME: long });
  assert.ok(Buffer.byteLength(socket) <= 103, `socket path is ${Buffer.byteLength(socket)} bytes`);
  assert.ok(!socket.startsWith(long), "it must not use the long home folder");
});

test("the CLI reaches the same socket the app serves", async () => {
  // A private temp home, so nothing real is touched whatever the platform.
  const home = await mkdtemp(path.join(os.tmpdir(), "rightu-home-"));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, RIGHTU_SOCKET: undefined, XDG_RUNTIME_DIR: undefined };
  const socket = controlPath(process.platform, env);
  const server = await serveControl(socket, (command) => `hello ${command}`);
  try {
    const { stdout } = await execFile(process.execPath, [cli, "status"], { env, timeout: 10_000 });
    assert.match(stdout, /hello status/);
  } finally {
    await server.close();
    await rm(home, { recursive: true, force: true });
  }
});
