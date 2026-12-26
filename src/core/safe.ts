// Decides which commands are plain reading, so that nobody has to say yes to "ls".
//
// This is a list of what is allowed, not of what is forbidden. A command that does not fit exactly
// is asked about. The shell has too many ways to write the same thing to list the dangerous ones.

/** One plain word: no quotes inside, no variables, no redirects, no escapes, no braces. */
const WORD = /^[A-Za-z0-9_@%+=:,.\/*?-]+$/;
/** A whole word in quotes, as in -name "*.test.ts". Still no variables or escapes. */
const QUOTED = /^(?:"[A-Za-z0-9_@%+=:,.\/*? |()[\]^-]*"|'[A-Za-z0-9_@%+=:,.\/*? |()[\]^-]*')$/;

interface Program {
  /** Options that only change what is printed. */
  options: RegExp;
  /** Options whose next word is a value and not a path. */
  values?: RegExp;
  /** How many of the first plain words are a search pattern. */
  patterns?: number;
  /** Only shows names, so it may look at any folder. */
  namesOnly?: boolean;
}

const PROGRAMS: Record<string, Program> = {
  pwd: { options: /^$/ },
  ls: { options: /^-[aAlhrtR1FS]+$/, namesOnly: true },
  cat: { options: /^-[nbs]+$/ },
  head: { options: /^-(?:\d+|n\d*|c\d*)$/, values: /^-[nc]$/ },
  tail: { options: /^-(?:\d+|n\d*|c\d*)$/, values: /^-[nc]$/ },
  wc: { options: /^-[lwcm]+$/ },
  // Not recursive: that would also print hidden files such as .env.
  grep: { options: /^-[niwcvEFlH]+$/, patterns: 1 },
  // Skips hidden and ignored files unless told otherwise.
  rg: { options: /^(?:-[niSwclFN]+|--files|--type|-t|-m)$/, values: /^(?:--type|-t|-m)$/, patterns: 1 },
  find: { options: /^-(?:name|iname|type|maxdepth|mindepth|not|o|path)$/, values: /^-(?:name|iname|type|maxdepth|mindepth|path)$/, namesOnly: true },
};

export function onlyReads(command: string, project: string): boolean {
  if (command.length > 400) return false;
  const words = command.trim().match(/"[^"]*"|'[^']*'|[^\s"']+/g) ?? [];
  // Anything glued together, like de"lete", does not come back the same.
  if (words.join(" ") !== command.trim().replace(/[ \t]+/g, " ")) return false;
  const [name, ...rest] = words;
  // Printing some lines of a file, the way coding agents like to read.
  if (name === "sed") {
    const [quiet, lines, ...files] = rest;
    if (quiet !== "-n" || !/^(['"]?)\d+(,\d+)?p\1$/.test(lines ?? "") || !files.length) return false;
    return onlyReads(["cat", ...files].join(" "), project);
  }
  const program = name && Object.hasOwn(PROGRAMS, name) ? PROGRAMS[name] : undefined;
  if (!program) return false;

  let patterns = program.patterns ?? 0;
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i]!;
    const quoted = QUOTED.test(word);
    if (!quoted && !WORD.test(word)) return false;
    const plain = quoted ? word.slice(1, -1) : word;
    if (plain.startsWith("-")) {
      // A quoted option is still an option to the program.
      if (!program.options.test(plain)) return false;
      if (plain === "--files") patterns = 0;
      if (program.values?.test(plain)) {
        const value = rest[++i];
        if (!value || value.startsWith("-") || !(WORD.test(value) || QUOTED.test(value))) return false;
      }
    } else if (patterns > 0) patterns--;
    else if (!insideProject(plain, project, program.namesOnly ?? false)) return false;
  }
  return true;
}

function insideProject(path: string, project: string, anywhere: boolean): boolean {
  const parts = path.split("/");
  if (parts.includes("..")) return false;
  if (anywhere) return true;
  const root = project.replace(/\/+$/, "");
  const within = path.startsWith("/") ? path === root || path.startsWith(`${root}/`) : true;
  const local = path.startsWith("/") ? path.slice(root.length).split("/") : parts;
  // Hidden files hold keys and settings. "*" does not match them, but ".*" would.
  return within && local.every((part) => part === "" || part === "." || !part.startsWith("."));
}

const HARMLESS = new Set([...Object.keys(PROGRAMS), "df", "du", "lsblk", "echo", "printf", "date", "uname", "which", "whoami", "uptime", "free", "ps", "stat", "file", "sort", "uniq", "cut", "tree", "git status", "git diff", "git log", "git show"]);
/** Whether always allowing these programs can't do harm. "find" and "sed" can delete and change files. */
export function harmlessAlways(covers: string[]): boolean {
  return covers.length > 0 && covers.every((one) => HARMLESS.has(one) && !["find", "sed", "awk", "xargs"].includes(one));
}
