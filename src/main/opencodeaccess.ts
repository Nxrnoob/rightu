// Finds the OpenCode that is already running on this computer.
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { OpenCodeAccess } from "../connectors/opencode.ts";

/** OpenCode's app and terminal share one background service, and note its address and password here. */
export function serviceFile(env: NodeJS.ProcessEnv = process.env, home = homedir()): string {
  return join(env.XDG_STATE_HOME || join(home, ".local", "state"), "opencode", "service.json");
}

export async function openCodeAccess(fallback: { url: string; username: string }): Promise<OpenCodeAccess> {
  const password = process.env.OPENCODE_SERVER_PASSWORD;
  if (password) return { ...fallback, password };
  try {
    const service = JSON.parse(await readFile(serviceFile(), "utf8")) as { url?: string; password?: string };
    if (service.url && service.password) return { url: service.url, password: service.password, username: fallback.username };
  } catch {
    // Not running, or an older OpenCode.
  }
  throw new Error("OpenCode is not running");
}
