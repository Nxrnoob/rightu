// The messages between the widget and the app behind it.
import type { Line, View } from "../core/rightu.ts";

export type AppState = "connected" | "waiting" | "connecting" | "not-connected" | "not-installed";

/** The steps of the introduction, after the key. */
export type Welcome = "apps" | "listen" | "practice" | "done";

export interface Setup {
  /** True when a Sarvam key is saved. The key itself never goes to the widget. */
  key: boolean;
  t3: AppState;
  opencode: AppState;
  listening: "always" | "hold" | "press";
  /** Not every computer says when a key is let go. */
  canHold: boolean;
  /** The step of the introduction that is on screen, or null. */
  welcome: Welcome | null;
  /** The very first start. Later, the introduction can be closed. */
  first: boolean;
  /** The microphone was turned off for now. */
  micOff: boolean;
  muted: boolean;
  look: "bubbles" | "dots";
  keepLog: boolean;
  /** The voice in use for each language. */
  voices: Record<string, string>;
  /** How big it is on screen, where 1 is normal. */
  size: number;
  /** The sessions stand side by side, not behind one another. */
  row: boolean;
  /** The keys of the sessions that always stay on screen. */
  pinned: string[];
  /** The key to hold on Sway, and the shortcut elsewhere. */
  talkKey: string;
  /** That key is held while talking. Elsewhere it is pressed once to start and once to end. */
  holdsKey: boolean;
  /** Turns the open microphone on and off. */
  micKey: string;
  /** Why one of the keys does not work. */
  talkKeyProblem: string;
  micKeyProblem: string;
  /** Whether the system lets Rightu use the microphone. Only a Mac says no here. */
  mic: "asking" | "allowed" | "blocked";
  /** Why connecting to T3 Code did not work. */
  t3Problem: string;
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
  /** Sound to play. Speech is MP3 and comes with its line. The two notes of the microphone key are plain sound. */
  audio: [sound: Uint8Array, line?: Line];
  /** All sound of a sentence was sent. */
  lineEnd: [id: number];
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
  /** How much speech is still to be played, and how long it was silent because the rest came too late. In ms. */
  playing: [left: number, gap: number];
  approve: [key: string, pendingId: string, allow: boolean, always?: boolean];
  pick: [key: string, pendingId: string, labels: string[]];
  focus: [key: string];
  /** Keep a session on screen, or let it go again. */
  pin: [key: string, on: boolean];
  height: [number];
  /** The mouse is over something that can be clicked. Elsewhere, clicks go to the app behind the widget. */
  solid: [boolean];
  /** The avatar is being dragged. Followed by how far it has moved since, in screen pixels. */
  dragStart: [];
  drag: [dx: number, dy: number];
  /** The right mouse button, with the session it was over. */
  menu: [key?: string];
  micSettings: [];
  saveKey: [string];
  pasteKey: [];
  /** Opens the page where a key is made. */
  getKey: [];
  /** Goes to this step of the introduction, or ends it. */
  welcome: [Welcome | null];
  connectT3: [];
  connectOpenCode: [boolean];
  /** A new key is being recorded in the settings. */
  recordKey: [on: boolean];
  set: [name: "listening" | "look" | "muted" | "voice" | "keepLog" | "talkKey" | "micKey" | "micOff" | "size" | "row", value: string | number | boolean];
}

export interface Bridge {
  send<K extends keyof FromWidget>(channel: K, ...args: FromWidget[K]): void;
  on<K extends keyof ToWidget>(channel: K, handler: (...args: ToWidget[K]) => void): void;
}
