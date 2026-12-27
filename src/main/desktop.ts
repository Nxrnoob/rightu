// Everything that differs between desktops: the talk key and keeping the widget on top.
import { execFile } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { globalShortcut } from "electron";
import { readable, written } from "./keys.ts";
import { keyTaken } from "./swaykeys.ts";
import type { Config } from "./config.ts";

export interface Desktop {
  hint: string;
  /** Why a key does not work, in words. Empty when it does. */
  problems: { talk: string; mic: string };
  /** Called once the widget is on screen. */
  settle(place: { x: number; y: number }): void;
  close(): void;
}

const onSway = () => process.platform === "linux" && Boolean(process.env.SWAYSOCK);
const sway = (command: string) => new Promise<boolean>((resolve) => execFile("swaymsg", [command], { timeout: 3000 }, (error) => resolve(!error)));

export function openDesktop(config: Config, talk: { toggle: () => void }, toggleMic: () => void, cli: string): Desktop {
  const cleanup: (() => void)[] = [];
  const hints: string[] = [];
  const problems = { talk: "", mic: "" };

  if (onSway()) {
    if (config.holdKey) {
      const key = config.holdKey;
      if (keyTaken(swayConfig(), key)) hints.push(`${key} is already used in Sway`);
      else {
        void sway(`bindsym --no-repeat ${key} exec ${cli} talk start`);
        void sway(`bindsym --release ${key} exec ${cli} talk stop`);
        cleanup.push(() => (void sway(`unbindsym ${key}`), void sway(`unbindsym --release ${key}`)));
        hints.push(`Hold ${key} to talk`);
      }
    }
    if (config.micKey && config.micKey !== config.holdKey) {
      const key = config.micKey;
      if (keyTaken(swayConfig(), key)) hints.push(`${key} is already used in Sway`);
      else {
        void sway(`bindsym --no-repeat ${key} exec ${cli} mic toggle`);
        cleanup.push(() => void sway(`unbindsym ${key}`));
      }
    }
  } else {
    cleanup.push(() => globalShortcut.unregisterAll());
    if (config.shortcut) {
      if (register(config.shortcut, talk.toggle)) hints.push(`${readable(config.shortcut)} to talk`);
      else problems.talk = taken(config.shortcut);
    }
    if (config.micKey && !register(config.micKey, toggleMic)) problems.mic = taken(config.micKey);
  }
  hints.push("Hold the round button to talk");

  return {
    hint: hints[0]!,
    problems,
    settle({ x, y }) {
      // Wayland does not let a window place itself or stay on top, so Sway is asked to.
      if (onSway()) void sway(`[app_id="rightu"] floating enable, sticky enable, border none, move absolute position ${x} ${y}`);
    },
    close() {
      for (const undo of cleanup.splice(0)) undo();
    },
  };
}

const taken = (shortcut: string) => `${readable(shortcut)} can't be used here. Try another one.`;

/** A shortcut that is written wrong is refused or throws, and one that is taken returns false. */
function register(shortcut: string, act: () => void): boolean {
  const keys = written(shortcut);
  try {
    return keys !== null && globalShortcut.register(keys, act);
  } catch {
    return false;
  }
}

/** Sway's own config, with the files it includes when they are in the usual place. */
function swayConfig(): string {
  const dir = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "sway");
  const read = (file: string) => {
    try {
      return readFileSync(file, "utf8");
    } catch {
      return "";
    }
  };
  let extra: string[] = [];
  try {
    extra = readdirSync(join(dir, "config.d")).map((name) => join(dir, "config.d", name));
  } catch {
    // Most setups have no such folder.
  }
  return [join(dir, "config"), ...extra].map(read).join("\n");
}
