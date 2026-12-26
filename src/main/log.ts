// What Rightu heard, decided and did, one line each. Stays on this computer.
import { appendFile, mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Trace } from "../core/rightu.ts";

const KEEP_DAYS = 14;

export class Log {
  #dir: string;
  #last: Promise<unknown>;

  constructor(dir: string) {
    this.#dir = join(dir, "log");
    this.#last = mkdir(this.#dir, { recursive: true, mode: 0o700 }).then(() => this.#tidy());
  }

  write(entry: Trace): void {
    const now = new Date();
    const line = `${JSON.stringify({ at: now.toISOString(), ...entry })}\n`;
    const file = join(this.#dir, `${now.toISOString().slice(0, 10)}.jsonl`);
    this.#last = this.#last.then(() => appendFile(file, line, { mode: 0o600 })).catch(() => {});
  }

  async #tidy(): Promise<void> {
    const oldest = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
    for (const name of await readdir(this.#dir)) if (/^\d{4}-\d\d-\d\d\.jsonl$/.test(name) && name.slice(0, 10) < oldest) await rm(join(this.#dir, name));
  }
}
