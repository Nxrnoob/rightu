// Where Rightu keeps its things on each system, and what can be changed in config.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { AgentName } from "../core/types.ts";

export interface Config {
  /** "always" keeps the microphone open. "key" listens only while the talk key is used. */
  listening: "always" | "key";
  /** With "key": hold it while talking. Otherwise one press is enough, and Rightu hears when the user has finished. */
  hold: boolean;
  muted: boolean;
  /** The introduction still has to be shown. Only true after the very first start. */
  welcome: boolean;
  /** "bubbles" have a face for every session. "dots" is one small bar. */
  look: "bubbles" | "dots";
  /** Notes what was heard and done, on this computer only. */
  keepLog: boolean;
  pace: number;
  /** The Bulbul voice for Hindi and English. */
  voice: string;
  /** The voices for other languages, such as { "ta-IN": "nila_ta_customer" }. */
  voices: Record<string, string>;
  /** The talk key. Works on Mac, Windows and most Linux desktops. */
  shortcut: string | null;
  /** Sway only: hold this key to talk, for example "Mod4+z". Set while Rightu runs, never saved in Sway's config. */
  holdKey: string | null;
  /** Turns listening all the time on and off. On Sway it is set like `holdKey`. */
  micKey: string | null;
  /** How big it is on screen, where 1 is normal. One of SIZES in window.ts. */
  size: number;
  /** The sessions stand side by side, not behind one another. */
  row: boolean;
  /** The keys of the sessions that always stay on screen. */
  pinned: string[];
  defaultAgent: AgentName;
  /** `model` is for new threads. Without it, Rightu uses the project's default or the model used last. */
  t3code: { enabled: boolean; home: string; permissions: "auto" | "approval-required"; model?: { instanceId: string; model: string } };
  opencode: { enabled: boolean; url: string; username: string };
}

const DEFAULTS: Config = {
  listening: "always",
  hold: true,
  muted: false,
  welcome: false,
  look: "bubbles",
  keepLog: true,
  pace: 1.05,
  voice: "simran_enhi_companion",
  voices: {},
  shortcut: "CommandOrControl+Shift+Space",
  holdKey: null,
  // The talk key with Alt. Sway has its own way of writing keys, so there it is empty at first.
  micKey: process.env.SWAYSOCK ? null : "CommandOrControl+Shift+Alt+Space",
  size: 1,
  row: false,
  pinned: [],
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

export function saveConfig(dir: string, config: Config): void {
  writeFileSync(join(dir, "config.json"), `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
}

export function loadConfig(dir: string): Config {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, "config.json");
  if (!existsSync(file)) {
    const first = { ...DEFAULTS, welcome: true };
    saveConfig(dir, first);
    return first;
  }
  const saved = JSON.parse(readFileSync(file, "utf8")) as Partial<Config>;
  const pinned = Array.isArray(saved.pinned) ? saved.pinned.filter((key) => typeof key === "string") : [];
  return { ...DEFAULTS, ...saved, pinned, t3code: { ...DEFAULTS.t3code, ...saved.t3code }, opencode: { ...DEFAULTS.opencode, ...saved.opencode } };
}
