// Where Rightu keeps its things on each system, and what can be changed in config.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { AgentName } from "../core/types.ts";

export interface Config {
  /** hi-IN, ta-IN, te-IN, kn-IN, bn-IN, mr-IN or en-IN. The Indian ones also understand English and the mix. */
  language: string;
  /** A Bulbul v4 Flash voice. Null picks one that suits the language. */
  voice: string | null;
  pace: number;
  /** Press once to talk, press again to finish. Works on Mac, Windows and most Linux desktops. */
  shortcut: string;
  /** Sway only: hold this key to talk, for example "Mod4+grave". Set while Rightu runs, never saved in Sway's config. */
  holdKey: string | null;
  defaultAgent: AgentName;
  /** `model` is for new threads. Without it, Rightu uses the project's default or the model used last. */
  t3code: { enabled: boolean; home: string; permissions: "auto" | "approval-required"; model?: { instanceId: string; model: string } };
  opencode: { enabled: boolean; url: string; username: string };
}

const DEFAULTS: Config = {
  language: "hi-IN",
  voice: null,
  pace: 1.05,
  shortcut: "CommandOrControl+Shift+Space",
  holdKey: null,
  defaultAgent: "t3code",
  t3code: { enabled: true, home: join(homedir(), ".t3"), permissions: "auto" },
  opencode: { enabled: false, url: "http://127.0.0.1:4096", username: "opencode" },
};

export function configDir(platform = process.platform, env: NodeJS.ProcessEnv = process.env, home = homedir()): string {
  if (env.RIGHTU_HOME) return env.RIGHTU_HOME;
  if (platform === "darwin") return join(home, "Library", "Application Support", "Rightu");
  if (platform === "win32") return join(env.APPDATA ?? join(home, "AppData", "Roaming"), "Rightu");
  return join(env.XDG_CONFIG_HOME || join(home, ".config"), "rightu");
}

export function loadConfig(dir: string): Config {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, "config.json");
  if (!existsSync(file)) {
    writeFileSync(file, `${JSON.stringify(DEFAULTS, null, 2)}\n`, { mode: 0o600 });
    return DEFAULTS;
  }
  const saved = JSON.parse(readFileSync(file, "utf8")) as Partial<Config>;
  return { ...DEFAULTS, ...saved, t3code: { ...DEFAULTS.t3code, ...saved.t3code }, opencode: { ...DEFAULTS.opencode, ...saved.opencode } };
}
