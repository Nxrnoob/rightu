// Keys and tokens, locked with the system keychain where there is one.
import { safeStorage } from "electron";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type SecretName = "sarvam" | "t3code" | "opencode";

export class Secrets {
  #file: string;
  #values: Partial<Record<SecretName, string>>;

  constructor(dir: string) {
    this.#file = join(dir, "secrets.json");
    this.#values = existsSync(this.#file) ? (JSON.parse(readFileSync(this.#file, "utf8")) as Partial<Record<SecretName, string>>) : {};
  }

  get(name: SecretName): string | null {
    const saved = this.#values[name];
    if (!saved) return null;
    if (!saved.startsWith("locked:")) return saved.replace(/^plain:/, "");
    try {
      return safeStorage.decryptString(Buffer.from(saved.slice(7), "base64"));
    } catch {
      return null; // The keychain changed. Asking for it again is the only way.
    }
  }

  set(name: SecretName, value: string): void {
    this.#values[name] = safeStorage.isEncryptionAvailable() ? `locked:${safeStorage.encryptString(value).toString("base64")}` : `plain:${value}`;
    writeFileSync(this.#file, JSON.stringify(this.#values), { mode: 0o600 });
    chmodSync(this.#file, 0o600);
  }
}
