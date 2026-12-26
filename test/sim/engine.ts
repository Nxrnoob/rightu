// Runs the real Rightu engine and the real Sarvam models without a microphone or a speaker.
// What a person "says" goes in as text, as if the open microphone had heard it.
import { existsSync } from "node:fs";
import { Director } from "../../src/core/director.ts";
import type { Words } from "../../src/core/hearing.ts";
import { pickTerms, projectTerms } from "../../src/core/keyterms.ts";
import { Rightu, type Listening, type Speaking, type Trace } from "../../src/core/rightu.ts";
import { romanize } from "../../src/core/romanize.ts";
import { SarvamApi } from "../../src/core/sarvam/api.ts";
import type { Connector } from "../../src/core/types.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
export const api = new SarvamApi(process.env.SARVAM_API_KEY ?? process.env.sarvam_key ?? "");
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface Heard {
  /** Everything said aloud since the last call. */
  said: string[];
  did: Trace[];
}

export class Session {
  readonly rightu: Rightu;
  #next: ((words: Words) => void) | null = null;
  #trace: Trace[] = [];

  constructor(connectors: Connector[]) {
    const ears: Listening = {
      begin: () => new Promise((resolve) => (this.#next = resolve)),
      audio() {},
      end() {},
      cancel() {},
      setTerms() {},
    };
    // Sound is "played" thirty times faster than real speech.
    const voice: Speaking = {
      say: async (text, audio) => audio(Buffer.alloc(Math.max(20, Math.round((text.length * 65) / 30)) * 48)),
      hush() {},
    };
    this.rightu = new Rightu({
      ears,
      voice,
      director: new Director(api),
      connectors,
      defaultAgent: "t3code",
      termsFor: async (project, titles, names) => pickTerms({ titles, names, project: project ? await projectTerms(project.path) : [] }),
      pace: { gap: 20, progressHold: 4000, progressEvery: 30_000, answer: 1500, retry: 500 },
    });
    this.rightu.on("trace", (entry) => this.#trace.push(entry));
  }

  /** Says something and waits until Rightu has dealt with it and gone quiet. */
  async say(text: string, most = 20_000): Promise<Heard> {
    this.rightu.speechStart();
    const done = this.rightu.speechEnd();
    this.#next?.({ text, shown: romanize(text) });
    await done;
    await this.quiet(most, 2200);
    return this.take();
  }

  /** Waits until nothing has happened for a moment. */
  async quiet(most: number, calm = 300): Promise<void> {
    const end = Date.now() + most;
    let still = 0;
    let seen = this.#trace.length;
    while (Date.now() < end && still < calm) {
      await sleep(50);
      if (this.rightu.view.state === "idle" && this.#trace.length === seen) still += 50;
      else (still = 0), (seen = this.#trace.length);
      // Only a half-finished sentence needs the long wait.
      if (still >= 300 && this.#trace.at(-1)?.what !== "waiting for the rest") return;
    }
  }

  /** Waits for something to be said, such as a thread's answer. */
  async next(most: number): Promise<Heard> {
    const end = Date.now() + most;
    while (Date.now() < end && !this.#trace.some((entry) => entry.what === "said")) await sleep(100);
    await this.quiet(8000);
    return this.take();
  }

  take(): Heard {
    const did = this.#trace.splice(0);
    return { did, said: did.filter((entry) => entry.what === "said").map((entry) => String(entry.text)) };
  }
}

export function brief(entry: Trace): string {
  const { what, ...rest } = entry;
  if (what === "understood") return `understood as ${rest.kind} ${Number(rest.sure).toFixed(2)}${rest.thread ? `, thread "${rest.thread}"` : ""}${rest.project ? `, project ${rest.project}` : ""}${rest.agent ? `, app ${rest.agent}` : ""}, addressed ${Number(rest.addressed).toFixed(2)}, complete ${Number(rest.complete).toFixed(2)}`;
  return `${what}: ${Object.values(rest).map((value) => (typeof value === "string" ? value : JSON.stringify(value))).join(" | ").slice(0, 600)}`;
}
