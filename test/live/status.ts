// Asks "how is everything going?" about many different situations, to catch made-up states.
import { existsSync } from "node:fs";
import { Director } from "../../src/core/director.ts";
import { SarvamApi } from "../../src/core/sarvam/api.ts";
import type { Thread } from "../../src/core/types.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const director = new Director(new SarvamApi(process.env.SARVAM_API_KEY ?? process.env.sarvam_key ?? ""));
const make = (title: string, status: Thread["status"], minutes = 5): Thread => ({
  key: title, agent: "t3code", id: title, title, projectId: "p", projectName: "shop-app", status, lastReply: null, lastError: status === "failed" ? "Rate limit reached" : null, updatedAt: Date.now() - minutes * 60_000,
  pending: status === "waiting" ? { kind: "approval", id: "x", title: "Run a command", detail: "rm -rf build" } : null,
});
const situations: Record<string, Thread[]> = {
  "none active": [make("Redirect", "stopped"), make("Approval", "finished"), make("Question", "finished", 40), make("Add login page", "stopped", 200)],
  "one working": [make("Fix search", "running"), make("Dark mode", "finished"), make("Old task", "stopped", 300)],
  "one waiting": [make("Clean build", "waiting"), make("Dark mode", "finished")],
  "mixed": [make("Clean build", "waiting"), make("Fix search", "running"), make("Login page", "running"), make("Dark mode", "failed")],
  "empty": [],
};
const lines = await Promise.all(
  Object.entries(situations).flatMap(([name, threads]) =>
    ["सब कैसा चल रहा है?", "What's going on?"].flatMap((text, i) =>
      [0, 1].map(async () => {
        const said: string[] = [];
        for await (const part of director.reply(text, threads, threads[0] ?? null, [], i ? "english" : "hinglish")) said.push(part);
        return `${name.padEnd(12)} ${said.join(" ")}`;
      }),
    ),
  ),
);
console.log(lines.join("\n"));
