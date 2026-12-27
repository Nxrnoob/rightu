// Finds the T3 Code on this computer and gets a token for it.
import { execFile } from "node:child_process";
import { accessSync, constants, readFileSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
/** Read threads and send messages to them. Not settings, files, terminals or providers. */
const SCOPES = ["orchestration:read", "orchestration:operate"];

/** A file that execFile can run: present, not a folder, and executable. */
function isExecutable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/** npm's global prefix, when the user set one in ~/.npmrc. The default lives on PATH already. */
function npmPrefix(): string {
  try {
    for (const line of readFileSync(join(homedir(), ".npmrc"), "utf8").split("\n")) {
      const match = /^\s*prefix\s*=\s*(.+?)\s*$/.exec(line);
      if (match) return match[1]!;
    }
  } catch {
    // no .npmrc
  }
  return "";
}

/** Where t3 is usually installed, PATH first. An app started from Finder only has /usr/bin:/bin:/usr/sbin:/sbin. */
function t3Dirs(): string[] {
  const dirs: string[] = [];
  for (const dir of (process.env.PATH ?? "").split(delimiter)) if (dir) dirs.push(dir);
  const prefix = npmPrefix();
  const home = homedir();
  for (const dir of [prefix && join(prefix, "bin"), join(home, ".local", "bin"), join(home, ".bun", "bin"), join(home, ".volta", "bin"), "/opt/homebrew/bin", "/usr/local/bin"]) {
    if (dir) dirs.push(dir);
  }
  return [...new Set(dirs)];
}

/** The PATH a t3 npm script needs, so its "#!/usr/bin/env node" can find node. */
function t3Path(): string {
  return t3Dirs().join(delimiter);
}

export function t3Command(home: string, platform = process.platform): string {
  const name = platform === "win32" ? "t3.exe" : "t3";
  const own = join(home, "bin", name);
  if (isExecutable(own)) return own;
  // Windows finds .exe and .cmd on PATH itself, so its behaviour stays as it was.
  if (platform === "win32") return "t3";
  for (const dir of t3Dirs()) {
    const found = join(dir, name);
    if (isExecutable(found)) return found;
  }
  return "t3";
}

export async function t3Url(home: string): Promise<string> {
  try {
    const { origin } = JSON.parse(await readFile(join(home, "userdata", "server-runtime.json"), "utf8")) as { origin: string };
    return origin;
  } catch {
    throw new Error("T3 Code is not running");
  }
}

/** A short reason t3 could not hand over a token, without its output or the token. */
export function t3Error(error: unknown): Error {
  const err = error as { code?: number | string; killed?: boolean };
  if (err.code === "ENOENT" || err.code === 127) return new Error("T3 Code is not installed.");
  if (err.killed === true) return new Error("T3 Code took too long to answer. Is it running?");
  return new Error("T3 Code did not give access. Is it installed and running?");
}

/** Only called when the user clicks Connect, because it adds a session to their T3 Code. */
export async function issueT3Token(home: string): Promise<string> {
  const args = ["auth", "session", "issue", "--base-dir", home, ...SCOPES.flatMap((scope) => ["--scope", scope]), "--ttl", "30d", "--label", "Rightu", "--token-only"];
  const command = t3Command(home);
  // On Windows, a t3 installed with npm is a .cmd file, which only runs through a shell.
  const shell = process.platform === "win32" && !command.endsWith(".exe");
  const argv = shell ? args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)) : args;
  // A t3 npm script starts with "#!/usr/bin/env node", so the child needs node on its PATH.
  const env = process.platform === "win32" ? process.env : { ...process.env, PATH: t3Path() };
  let stdout: string;
  try {
    ({ stdout } = await run(command, argv, { timeout: 15_000, windowsHide: true, shell, env }));
  } catch (error) {
    // The original error can hold the command's output, so it is not passed on.
    throw t3Error(error);
  }
  const token = stdout.trim().split("\n").at(-1)?.trim();
  if (!token) throw t3Error({ code: 1 }); // ran, but printed no token
  return token;
}
