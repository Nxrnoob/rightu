import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pickTerms, projectTerms } from "../src/core/keyterms.ts";

test("pickTerms prioritizes names and project terms and reserves builtins", () => {
  const result = pickTerms({ names: ["MyApp"], project: ["ProjectTerm"], titles: ["fix OAuthFlow and thing", "add v2.4 support"] });
  assert.deepEqual(result.slice(0, 2), ["MyApp", "ProjectTerm"]);
  assert.ok(result.includes("OAuthFlow"));
  assert.ok(result.includes("kubectl"));
  assert.ok(result.length <= 50);
  assert.ok(result.filter(term => ["kubectl", "pnpm", "OAuth", "Prisma", "Tailwind", "Vite", "TypeScript", "Postgres", "Redis", "Docker", "middleware", "webhook", "localhost", "nginx", "GitHub", "commit", "PR"].includes(term)).length >= 12);
});

test("pickTerms deduplicates case insensitively and filters plain title words", () => {
  const result = pickTerms({ names: ["Thing", "thing"], project: [], titles: ["fix simple words add OAuthFlow"] });
  assert.equal(result.filter(term => term.toLowerCase() === "thing").length, 1);
  assert.ok(!result.includes("simple"));
  assert.ok(result.includes("OAuthFlow"));
});

test("projectTerms finds source basenames and dependency names", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "rightu-terms-"));
  try {
    await mkdir(path.join(root, "src"));
    await writeFile(path.join(root, "package.json"), JSON.stringify({ dependencies: { "@scope/UsefulPackage": "1", prisma: "1" } }));
    await writeFile(path.join(root, "src", "SpeechRouter.ts"), "export {};\n");
    await writeFile(path.join(root, "src", "index.ts"), "export {};\n");
    const terms = await projectTerms(root);
    assert.ok(terms.includes("UsefulPackage"));
    assert.ok(terms.includes("SpeechRouter"));
    assert.ok(!terms.includes("index"));
  } finally { await rm(root, { recursive: true, force: true }); }
});
