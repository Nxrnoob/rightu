// The messages between the widget and the app behind it.
import type { View } from "../core/rightu.ts";

export type AppState = "connected" | "waiting" | "not-connected" | "not-installed";

export interface Setup {
  /** True when a Sarvam key is saved. The key itself never goes to the widget. */
  key: boolean;
  t3: AppState;
  opencode: AppState;
  listening: "always" | "key";
  /** The microphone was turned off for now. */
  micOff: boolean;
  muted: boolean;
  keepLog: boolean;
  /** The voice in use, and the ones to choose from. */
  voice: string;
  voices: { speaker: string; name: string }[];
  /** The key to hold on Sway, and the shortcut elsewhere. */
  talkKey: string;
  /** Turns the open microphone on and off. */
  micKey: string;
  /** Why the key that was typed in does not work. */
  keyProblem: string;
  /** How to talk, in words for this computer. */
  hint: string;
}

export interface ToWidget {
  view: [View];
  setup: [Setup];
  mic: [boolean];
  /** Keep the microphone open all the time. */
  openMic: [boolean];
  settings: [];
  /** What was on the clipboard, for the key field. */
  pasted: [string];
  audio: [Uint8Array];
  hush: [];
  hold: [boolean];
}

export interface FromWidget {
  ready: [];
  press: [];
  release: [];
  sound: [Uint8Array];
  /** The last bit of sound has been sent. */
  soundEnd: [];
  micProblem: [string];
  approve: [key: string, pendingId: string, allow: boolean, always?: boolean];
  pick: [key: string, pendingId: string, labels: string[]];
  focus: [key: string];
  height: [number];
  menu: [];
  saveKey: [string];
  pasteKey: [];
  connectT3: [];
  connectOpenCode: [boolean];
  set: [name: "listening" | "muted" | "voice" | "keepLog" | "talkKey" | "micKey" | "micOff", value: string | boolean];
}

export interface Bridge {
  send<K extends keyof FromWidget>(channel: K, ...args: FromWidget[K]): void;
  on<K extends keyof ToWidget>(channel: K, handler: (...args: ToWidget[K]) => void): void;
}
