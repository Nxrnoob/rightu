// Finds a folder somebody named, such as "the Downloads folder". Only looks right inside the home folder.
import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Project } from "./types.ts";

export async function findFolder(name: string, home = homedir()): Promise<Project | null> {
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const wanted = plain(name);
  if (!wanted) return null;
  const entries = await readdir(home, { withFileTypes: true }).catch(() => []);
  const found = entries.find((entry) => entry.isDirectory() && !entry.name.startsWith(".") && plain(entry.name) === wanted);
  return found ? { id: join(home, found.name), name: found.name, path: join(home, found.name) } : null;
}
