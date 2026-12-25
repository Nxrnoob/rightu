// Finds the T3 Code on this computer and gets a token for it.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
/** Read threads and send messages to them. Not settings, files, terminals or providers. */
const SCOPES = ["orchestration:read", "orchestration:operate"];

export function t3Command(home: string, platform = process.platform): string {
  const own = join(home, "bin", platform === "win32" ? "t3.exe" : "t3");
  return existsSync(own) ? own : "t3";
}

export async function t3Url(home: string): Promise<string> {
  try {
    const { origin } = JSON.parse(await readFile(join(home, "userdata", "server-runtime.json"), "utf8")) as { origin: string };
    return origin;
  } catch {
    throw new Error("T3 Code is not running");
  }
}

/** Only called when the user clicks Connect, because it adds a session to their T3 Code. */
export async function issueT3Token(home: string): Promise<string> {
  const args = ["auth", "session", "issue", "--base-dir", home, ...SCOPES.flatMap((scope) => ["--scope", scope]), "--ttl", "30d", "--label", "Rightu", "--token-only"];
  try {
    const command = t3Command(home);
    // On Windows, a t3 installed with npm is a .cmd file, which only runs through a shell.
    const shell = process.platform === "win32" && !command.endsWith(".exe");
    const { stdout } = await run(command, shell ? args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)) : args, { timeout: 15_000, windowsHide: true, shell });
    const token = stdout.trim().split("\n").at(-1)?.trim();
    if (!token) throw new Error("empty");
    return token;
  } catch {
    // The original error can hold the command's output, so it is not passed on.
    throw new Error("T3 Code did not give access. Is it installed and running?");
  }
}
