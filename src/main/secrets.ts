// Keys and tokens, locked with the system keychain where there is one.
import { safeStorage } from "electron";
import { existsSync, readFileSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const NAMES = ["sarvam", "t3code", "opencode"] as const;
export type SecretName = (typeof NAMES)[number];

export class Secrets {
  #file: string;
  #saved: Partial<Record<SecretName, string>> = {};
  #open = new Map<SecretName, string>();
  #writing: Promise<void> = Promise.resolve();

  private constructor(file: string) {
    this.#file = file;
  }

  static async load(dir: string): Promise<Secrets> {
    const secrets = new Secrets(join(dir, "secrets.json"));
    if (existsSync(secrets.#file)) {
      try {
        secrets.#saved = JSON.parse(readFileSync(secrets.#file, "utf8")) as Partial<Record<SecretName, string>>;
      } catch {
        // A damaged file means asking for the key again.
      }
    }
    for (const name of NAMES) {
      const saved = secrets.#saved[name];
      if (saved?.startsWith("plain:")) secrets.#open.set(name, saved.slice(6));
      if (!saved?.startsWith("locked:")) continue;
      try {
        secrets.#open.set(name, (await safeStorage.decryptStringAsync(Buffer.from(saved.slice(7), "base64"))).result);
      } catch {
        // The keychain changed or stayed locked. The user is asked for it again.
      }
    }
    return secrets;
  }

  get(name: SecretName): string | null {
    return this.#open.get(name) ?? null;
  }

  async set(name: SecretName, value: string): Promise<void> {
    this.#open.set(name, value);
    const locked = await safeStorage
      .isAsyncEncryptionAvailable()
      .then((can) => (can ? safeStorage.encryptStringAsync(value) : null))
      .catch(() => null);
    this.#saved[name] = locked ? `locked:${locked.toString("base64")}` : `plain:${value}`;
    // One after the other, because the key and a token can be ready in the same moment.
    const write = async () => {
      const fresh = `${this.#file}.new`;
      await writeFile(fresh, JSON.stringify(this.#saved), { mode: 0o600 });
      await rename(fresh, this.#file);
    };
    await (this.#writing = this.#writing.catch(() => {}).then(write));
  }
}
