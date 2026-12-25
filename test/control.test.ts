import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { controlPath, sendControl, serveControl } from "../src/core/control.ts";

test("controlPath follows the environment and platform rules", () => {
  assert.equal(controlPath("linux", { RIGHTU_SOCKET: "/custom" }), "/custom");
  assert.equal(controlPath("linux", { XDG_RUNTIME_DIR: "/run/user/7" }), "/run/user/7/rightu.sock");
  assert.equal(controlPath("win32", { USERNAME: "alice" }), "\\\\.\\pipe\\rightu-alice");
});

test("control server handles success, escaped newlines, and thrown errors", async () => {
  const root = await mkdtemp(path.resolve(".rightu-control-"));
  const socket = path.join(root, "rightu.sock");
  const server = await serveControl(socket, (command, rest) => {
    if (command === "fail") throw new Error("nope");
    return `${command}:${rest}\nnext`;
  });
  try {
    assert.equal(await sendControl(socket, "say hello there"), "say:hello there\nnext");
    await assert.rejects(sendControl(socket, "fail"), /nope/);
  } finally { await server.close(); await rm(root, { recursive: true, force: true }); }
});

test("server rejects a second active instance", async () => {
  const root = await mkdtemp(path.resolve(".rightu-control-"));
  const socket = path.join(root, "rightu.sock");
  const server = await serveControl(socket, () => "ok");
  try { await assert.rejects(serveControl(socket, () => "other"), /Rightu is already running/); }
  finally { await server.close(); await rm(root, { recursive: true, force: true }); }
});
