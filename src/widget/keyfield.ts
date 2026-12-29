// The field for a key in the settings. Click it, press the keys, and they are recorded.
import { readable, written } from "../main/keys.ts";

/** Keys whose name is not simply what is printed on them. */
const NAMES: Record<string, string> = {
  Space: "Space", Enter: "Return", Tab: "Tab", Backspace: "Backspace", Delete: "Delete", Insert: "Insert", PrintScreen: "PrintScreen",
  ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown",
  NumpadAdd: "numadd", NumpadSubtract: "numsub", NumpadMultiply: "nummult", NumpadDivide: "numdiv", NumpadDecimal: "numdec", NumpadEnter: "Return",
};
/** Where a keyboard has these, when it can't be asked. */
const SIGNS: Record<string, string> = { Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", Backquote: "`" };

export type Pressed = Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey"> & { altGraph?: boolean };

/** The modifiers that are held, and the key if there is one. With ⌥ a Mac types "˚" for K, so the place of the key counts, not what it types. */
export function pressed(event: Pressed, mac: boolean, layout?: { get(code: string): string | undefined }): { held: string[]; key: string } {
  const held = event.altGraph
    ? ["AltGr"]
    : [event.ctrlKey && "Control", event.altKey && "Alt"].filter((name) => name !== false);
  if (event.shiftKey) held.push("Shift");
  if (event.metaKey) held.push(mac ? "Command" : "Super");
  const { code } = event;
  let key = NAMES[code] ?? "";
  if (/^F\d+$/.test(code)) key = code;
  else if (/^Numpad\d$/.test(code)) key = `num${code.at(-1)}`;
  else if (/^(Key.|Digit\d)$/.test(code) || SIGNS[code]) {
    const printed = layout?.get(code) ?? "";
    key = /^[\x21-\x7e]$/.test(printed) ? printed : (SIGNS[code] ?? code.at(-1)!);
    if (key === "+") key = "Plus";
  }
  return { held, key };
}

const mac = () => navigator.platform.startsWith("Mac");
const show = (shortcut: string) => readable(shortcut, mac() ? "darwin" : "linux");
let stop: (() => void) | null = null;

/** Ends a recording whose field is about to go away. */
export const stopRecording = () => stop?.();

export interface KeyField {
  /** As it is shown now. */
  value: string;
  /** Says what to do while it records. Empty when it stops. */
  tell(text: string): void;
  /** While it records, the keys must do nothing else. */
  recording(on: boolean): void;
  /** The new key, or "" for none. */
  save(shortcut: string): void;
}

export function keyField({ value, tell, recording, save }: KeyField): HTMLElement {
  const field = document.createElement("span");
  field.className = "keyfield";
  const main = document.createElement("button");
  main.type = "button";
  main.className = "keys";
  main.textContent = value || "Click to set";
  main.classList.toggle("none", !value);
  field.append(main);
  if (value) {
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "clear";
    clear.textContent = "×";
    clear.ariaLabel = "No key";
    clear.onclick = () => (stopRecording(), save(""));
    field.append(clear);
  }

  main.onclick = () => {
    if (stop) return stopRecording();
    let layout: { get(code: string): string | undefined } | undefined;
    const keyboard = (navigator as { keyboard?: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard;
    keyboard?.getLayoutMap().then((map) => (layout = map), () => {});
    const waiting = () => ((main.textContent = "Press the keys"), tell("Esc keeps it as it is."));
    const down = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      const { held, key } = pressed({ code: event.code, ctrlKey: event.ctrlKey, altKey: event.altKey, shiftKey: event.shiftKey, metaKey: event.metaKey, altGraph: event.getModifierState("AltGraph") }, mac(), layout);
      if (event.code === "Escape" && !held.length) return stopRecording();
      if (!key) return void (main.textContent = held.length ? `${show(held.join("+"))} …` : "Press the keys");
      const shortcut = written([...held, key].join("+"));
      main.textContent = show([...held, key].join("+"));
      if (!shortcut) return tell(`Other apps need that key. Hold ${mac() ? "⌘, ⌥ or ⌃" : "Ctrl or Alt"} with it.`);
      stopRecording();
      main.textContent = show(shortcut);
      save(shortcut);
    };
    const up = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (!event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey && main.textContent!.endsWith("…")) waiting();
    };
    const end = () => stopRecording();
    stop = () => {
      stop = null;
      removeEventListener("keydown", down, true);
      removeEventListener("keyup", up, true);
      removeEventListener("blur", end);
      main.removeEventListener("blur", end);
      main.classList.remove("recording");
      main.textContent = value || "Click to set";
      tell("");
      recording(false);
    };
    addEventListener("keydown", down, true);
    addEventListener("keyup", up, true);
    addEventListener("blur", end);
    main.classList.add("recording");
    recording(true);
    main.focus();
    main.addEventListener("blur", end);
    waiting();
  };
  return field;
}
