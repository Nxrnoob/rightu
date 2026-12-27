// Shortcuts, as a person writes them and as Electron wants them.
const MODIFIERS: { names: string[]; electron: string; mac: string; others: string }[] = [
  // In the order a Mac shows them.
  { names: ["⌃", "ctrl", "control"], electron: "Control", mac: "⌃", others: "Ctrl" },
  { names: ["⌥", "alt", "option", "opt"], electron: "Alt", mac: "⌥", others: "Alt" },
  { names: ["altgr"], electron: "AltGr", mac: "⌥", others: "AltGr" },
  { names: ["⇧", "shift"], electron: "Shift", mac: "⇧", others: "Shift" },
  { names: ["⌘", "cmd", "command"], electron: "Command", mac: "⌘", others: "Cmd" },
  { names: ["cmdorctrl", "commandorcontrol"], electron: "CommandOrControl", mac: "⌘", others: "Ctrl" },
  { names: ["super", "meta", "win"], electron: "Super", mac: "⌘", others: "Super" },
];
/** Work without a modifier, because nobody types text with them. */
const ALONE = /^(f([1-9]|1\d|2[0-4])|volume(up|down|mute)|media(nexttrack|previoustrack|stop|playpause)|printscreen)$/i;
const NAMED = /^(space|tab|capslock|numlock|scrolllock|plus|backspace|delete|insert|return|enter|up|down|left|right|home|end|pageup|pagedown|escape|esc|num(\d|dec|add|sub|mult|div))$/i;

const parts = (text: string) => text.replace(/[⌃⌥⇧⌘]/g, " $& ").split(/[\s+]+/).filter(Boolean);
const modifier = (name: string) => MODIFIERS.find(({ names }) => names.includes(name.toLowerCase()));

/**
 * What Electron calls this shortcut, or null when it is not one. Electron skips the words it doesn't know,
 * so "Foo+K" would take the plain K away from every other app.
 */
export function written(text: string): string | null {
  const used = new Set<string>();
  const keys: string[] = [];
  for (const part of parts(text)) {
    const found = modifier(part);
    if (found) used.add(found.electron);
    else keys.push(part);
  }
  const key = keys[0];
  if (!key || keys.length > 1) return null;
  if (!ALONE.test(key)) {
    if (!NAMED.test(key) && !/^[\x21-\x7e]$/.test(key)) return null;
    // Shift is how capitals are typed, and AltGr signs like @.
    if (![...used].some((name) => name !== "Shift" && name !== "AltGr")) return null;
  }
  const name = key.length === 1 ? key.toUpperCase() : key[0]!.toUpperCase() + key.slice(1);
  return [...MODIFIERS.map(({ electron }) => electron).filter((one) => used.has(one)), name].join("+");
}

/** The way it is shown: "⇧ ⌘ Space" on a Mac, "Ctrl + Shift + Space" elsewhere. */
export function readable(shortcut: string, platform = process.platform): string {
  const mac = platform === "darwin";
  const names = parts(shortcut).map((part) => {
    const found = modifier(part);
    return found ? (mac ? found.mac : found.others) : part;
  });
  if (!mac) return names.join(" + ");
  const order = MODIFIERS.map((one) => one.mac);
  const signs = names.filter((name) => order.includes(name)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return [...signs, ...names.filter((name) => !order.includes(name))].join(" ");
}
