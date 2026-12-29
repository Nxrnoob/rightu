/** Whether a key is already bound in a Sway config. Taking it over would break something the user relies on. */
export function keyTaken(config: string, key: string): boolean {
  const variables = new Map([...config.matchAll(/^\s*set\s+(\$\S+)\s+(.+?)\s*$/gm)].map((match) => [match[1]!, match[2]!]));
  const plain = (keys: string) =>
    keys
      .replace(/\$\w+/g, (name) => variables.get(name) ?? name)
      .toLowerCase()
      .replace(/\b(super|logo)\b/g, "mod4")
      .replace(/\balt\b/g, "mod1")
      .split("+")
      .sort()
      .join("+");
  const wanted = plain(key);
  return [...config.matchAll(/^\s*bindsym\s+(?:--\S+\s+)*(\S+)/gm)].some((match) => plain(match[1]!) === wanted);
}

const KEYSYMS: Record<string, string> = {
  Control: "Ctrl", Super: "Mod4", Command: "Mod4", CommandOrControl: "Ctrl", AltGr: "Mod5", Space: "space", Backspace: "BackSpace", PageUp: "Prior", PageDown: "Next", Plus: "plus", PrintScreen: "Print",
  "-": "minus", "=": "equal", "[": "bracketleft", "]": "bracketright", "\\": "backslash", ";": "semicolon", "'": "apostrophe", ",": "comma", ".": "period", "/": "slash", "`": "grave",
};

/** A recorded key the way Sway writes it: "Super+Shift+K" is "Mod4+Shift+k". */
export function forSway(shortcut: string): string {
  return shortcut
    .split("+")
    .map((name) => KEYSYMS[name] ?? (name.length === 1 ? name.toLowerCase() : name.replace(/^num(\d)$/i, "KP_$1")))
    .join("+");
}
