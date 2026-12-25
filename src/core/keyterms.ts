import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const execFileAsync = promisify(execFile);
const builtins = ["kubectl", "pnpm", "OAuth", "Prisma", "Tailwind", "Vite", "TypeScript", "Postgres", "Redis", "Docker", "middleware", "webhook", "localhost", "nginx", "GitHub", "commit", "PR", "JavaScript", "Node.js", "npm", "YAML", "JSON", "GraphQL", "SSH", "SQLite", "WebSocket", "Electron", "React", "Git"];
const generic = new Set(["index", "main", "readme", "license", "package", "package.json", "tsconfig", "tsconfig.json", "test", "tests", "spec", "types", "utils", "util", "config", "constants", "helpers", "app", "lib"]);
const ignoredDirs = new Set(["node_modules", ".git", "dist", "build"]);
const ignoredExt = new Set([".lock", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".svg", ".woff", ".woff2", ".ttf", ".otf", ".eot", ".mp3", ".mp4", ".pdf", ".zip", ".map"]);

function candidate(file: string): string | null {
  const base = path.basename(file);
  if (/\.(?:min\.|lock$)/i.test(base)) return null;
  const ext = path.extname(base);
  if (ignoredExt.has(ext.toLowerCase())) return null;
  const name = ext ? base.slice(0, -ext.length) : base;
  if (!name || name.length > 40 || generic.has(name.toLowerCase()) || /^[\da-f]{8,}$/i.test(name) || /^[\d_-]+$/.test(name)) return null;
  if (!/[a-z]/i.test(name)) return null;
  return name;
}

async function walkTopTwo(root: string): Promise<Array<{ file: string; mtime: number }>> {
  const files: Array<{ file: string; mtime: number }> = [];
  async function visit(dir: string, depth: number): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || ignoredDirs.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory() && depth < 2) await visit(full, depth + 1);
      else if (entry.isFile()) {
        const info = await stat(full);
        files.push({ file: path.relative(root, full), mtime: info.mtimeMs });
      }
    }
  }
  await visit(root, 0);
  return files;
}

export async function projectTerms(projectPath: string): Promise<string[]> {
  try {
    const result: Array<{ file: string; mtime: number }> = [];
    let files: string[];
    try {
      const { stdout } = await execFileAsync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: projectPath, timeout: 2000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
      files = stdout.split(/\r?\n/).filter(Boolean).slice(0, 5000);
    } catch {
      files = (await walkTopTwo(projectPath)).map(item => item.file);
    }
    const packagePath = path.join(projectPath, "package.json");
    let packageData: Record<string, unknown> = {};
    try { packageData = JSON.parse(await readFile(packagePath, "utf8")) as Record<string, unknown>; } catch { /* optional metadata */ }
    const deps: string[] = [];
    for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
      const entries = packageData[field];
      if (entries && typeof entries === "object") deps.push(...Object.keys(entries as Record<string, unknown>).map(name => name.replace(/^@[^/]+\//, "")));
    }
    for (const file of files) {
      const name = candidate(file);
      if (!name) continue;
      try { result.push({ file: name, mtime: (await stat(path.join(projectPath, file))).mtimeMs }); }
      catch { result.push({ file: name, mtime: 0 }); }
    }
    result.sort((a, b) => b.mtime - a.mtime);
    const seen = new Set<string>();
    const output: string[] = [];
    for (const value of [...deps, ...result.map(item => item.file)]) {
      const name = value.trim();
      const key = name.toLowerCase();
      if (!name || name.length > 40 || generic.has(key) || seen.has(key)) continue;
      seen.add(key); output.push(name);
      if (output.length === 60) break;
    }
    return output;
  } catch { return []; }
}

function titleWords(title: string): string[] {
  return title.split(/\s+/).filter(word => /\d|\.|[A-Z].*[a-z]|[_-]/.test(word) && word.length <= 64 && (/[\d._-]/.test(word) || /[A-Z]/.test(word.slice(1))));
}

export function pickTerms(input: { titles: string[]; project: string[]; names: string[] }): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (value: string, limit: number): void => {
    const term = value.trim();
    const key = term.toLowerCase();
    if (!term || term.length > 64 || seen.has(key) || out.length >= limit) return;
    seen.add(key); out.push(term);
  };
  for (const value of input.names) add(value, 38);
  for (const value of input.project) add(value, 38);
  for (const value of input.titles.flatMap(titleWords)) add(value, 38);
  for (const value of builtins) add(value, 50);
  return out;
}
