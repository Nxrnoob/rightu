import { contextBridge, ipcRenderer } from "electron";
import type { Bridge, FromWidget, ToWidget } from "./bridge.ts";

const SEND: Record<keyof FromWidget, true> = {
  ready: true, press: true, release: true, sound: true, soundEnd: true, micProblem: true, playing: true, approve: true,
  pick: true, focus: true, pin: true, height: true, solid: true, dragStart: true, drag: true, menu: true, micSettings: true, saveKey: true, pasteKey: true, getKey: true, welcome: true, connectT3: true, connectOpenCode: true, recordKey: true, set: true,
};
const RECEIVE: Record<keyof ToWidget, true> = { view: true, setup: true, mic: true, openMic: true, settings: true, pasted: true, audio: true, lineEnd: true, hush: true, hold: true };

const bridge: Bridge = {
  send: (channel, ...args) => {
    if (Object.hasOwn(SEND, channel)) ipcRenderer.send(channel, ...args);
  },
  on: (channel, handler) => {
    if (Object.hasOwn(RECEIVE, channel)) ipcRenderer.on(channel, (_event, ...args) => handler(...(args as never)));
  },
};
contextBridge.exposeInMainWorld("rightu", bridge);
