// Everything that differs between desktops: the talk key and keeping the widget on top.
import { execFile } from "node:child_process";
import { globalShortcut } from "electron";
import type { Config } from "./config.ts";

export interface Desktop {
  hint: string;
  /** Called once the widget is on screen. */
  settle(place: { x: number; y: number }): void;
  close(): void;
}

const onSway = () => process.platform === "linux" && Boolean(process.env.SWAYSOCK);
const sway = (command: string) => new Promise<boolean>((resolve) => execFile("swaymsg", [command], { timeout: 3000 }, (error) => resolve(!error)));

export function openDesktop(config: Config, talk: { toggle: () => void }, cli: string): Desktop {
  const cleanup: (() => void)[] = [];
  const hints: string[] = [];

  if (onSway()) {
    if (config.holdKey) {
      const key = config.holdKey;
      void sway(`bindsym --no-repeat ${key} exec ${cli} talk start`);
      void sway(`bindsym --release ${key} exec ${cli} talk stop`);
      cleanup.push(() => (void sway(`unbindsym ${key}`), void sway(`unbindsym --release ${key}`)));
      hints.push(`Hold ${key} to talk`);
    }
  } else if (globalShortcut.register(config.shortcut, talk.toggle)) {
    cleanup.push(() => globalShortcut.unregisterAll());
    hints.push(`${readable(config.shortcut)} to talk`);
  }
  hints.push("Hold the round button to talk");

  return {
    hint: hints[0]!,
    settle({ x, y }) {
      // Wayland does not let a window place itself or stay on top, so Sway is asked to.
      if (onSway()) void sway(`[app_id="rightu"] floating enable, sticky enable, border none, move absolute position ${x} ${y}`);
    },
    close() {
      for (const undo of cleanup.splice(0)) undo();
    },
  };
}

function readable(shortcut: string): string {
  const mac = process.platform === "darwin";
  return shortcut.replace("CommandOrControl", mac ? "⌘" : "Ctrl").replaceAll("+", mac ? " " : " + ");
}
