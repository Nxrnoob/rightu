// The messages between the widget and the app behind it.
import type { View } from "../core/rightu.ts";

export interface Setup {
  /** True when a Sarvam key is saved. The key itself never goes to the widget. */
  key: boolean;
  t3: "connected" | "not-connected" | "not-installed";
  /** How to talk, in words for this computer. */
  hint: string;
}

export interface ToWidget {
  view: [View];
  setup: [Setup];
  mic: [boolean];
  audio: [Uint8Array];
  hush: [];
}

export interface FromWidget {
  ready: [];
  press: [];
  release: [];
  sound: [Uint8Array];
  /** The last bit of sound has been sent. */
  soundEnd: [];
  micProblem: [string];
  approve: [key: string, pendingId: string, allow: boolean];
  pick: [key: string, pendingId: string, labels: string[]];
  focus: [key: string];
  height: [number];
  menu: [];
  saveKey: [string];
  connectT3: [];
}

export interface Bridge {
  send<K extends keyof FromWidget>(channel: K, ...args: FromWidget[K]): void;
  on<K extends keyof ToWidget>(channel: K, handler: (...args: ToWidget[K]) => void): void;
}
