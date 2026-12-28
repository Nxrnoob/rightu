import { test } from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { issueT3Token, t3Command, t3Error } from "../src/main/t3access.ts";

const unix = process.platform !== "win32";

/** Runs fn with the given environment variables swapped in, then puts them back. */
async function withEnv<T>(changes: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(changes)) {
    saved[key] = process.env[key];
    if (changes[key] === undefined) delete process.env[key];
    else process.env[key] = changes[key];
  }
  try {
    return await fn();
  } finally {
    for (const key of Object.keys(changes)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

/** A t3 that exists in the t3code home, doing whatever the shell script says. */
async function ownT3(home: string, script: string): Promise<string> {
  const bin = join(home, "bin");
  await mkdir(bin, { recursive: true });
  const file = join(bin, unix ? "t3" : "t3.exe");
  await writeFile(file, `#!/bin/sh\n${script}`);
  await chmod(file, 0o755);
  return file;
}

test("a t3 failure is told without its output or the token", () => {
  assert.match(t3Error({ code: "ENOENT" }).message, /not installed/);
  assert.match(t3Error({ code: 127 }).message, /not installed/);
  assert.match(t3Error({ killed: true }).message, /took too long/);
  assert.match(t3Error({ code: 1 }).message, /did not give access/);
});

test("t3Command returns the t3 in the t3code home", async () => {
  const home = await mkdtemp(join(tmpdir(), "rightu-t3-"));
  try {
    const own = await ownT3(home, "exit 0\n");
    assert.equal(t3Command(home), own);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("t3Command finds t3 on PATH", { skip: !unix }, async () => {
  const home = await mkdtemp(join(tmpdir(), "rightu-t3-"));
  const onPath = await mkdtemp(join(tmpdir(), "rightu-t3path-"));
  try {
    const found = join(onPath, "t3");
    await writeFile(found, "#!/bin/sh\nexit 0\n");
    await chmod(found, 0o755);
    await withEnv({ HOME: home, PATH: onPath }, async () => {
      assert.equal(t3Command(home), found);
    });
  } finally {
    await rm(home, { recursive: true, force: true });
    await rm(onPath, { recursive: true, force: true });
  }
});

test("t3Command finds t3 in a usual place when PATH is short", { skip: !unix }, async () => {
  // An app started from Finder only has /usr/bin:/bin:/usr/sbin:/sbin.
  const home = await mkdtemp(join(tmpdir(), "rightu-t3-"));
  try {
    const bin = join(home, ".local", "bin");
    await mkdir(bin, { recursive: true });
    const file = join(bin, "t3");
    await writeFile(file, "#!/bin/sh\nexit 0\n");
    await chmod(file, 0o755);
    await withEnv({ HOME: home, PATH: "/usr/bin:/bin" }, async () => {
      assert.equal(t3Command(home), file);
    });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("t3Command says plain t3 when it is not installed", async () => {
  const home = await mkdtemp(join(tmpdir(), "rightu-t3-"));
  try {
    // An empty PATH and home, so nothing on this machine is mistaken for an install.
    await withEnv({ HOME: home, PATH: "" }, async () => {
      assert.equal(t3Command(home), "t3");
    });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("issueT3Token asks for a token and returns it", { skip: !unix }, async () => {
  const home = await mkdtemp(join(tmpdir(), "rightu-t3-"));
  try {
    const argsFile = join(home, "args.txt");
    await ownT3(home, `printf '%s\\n' "$@" > ${JSON.stringify(argsFile)}\necho sk_fake_token_123\n`);
    assert.equal(await issueT3Token(home), "sk_fake_token_123");
    const args = (await readFile(argsFile, "utf8")).split("\n").filter(Boolean);
    assert.deepEqual(args, ["auth", "session", "issue", "--base-dir", home, "--scope", "orchestration:read", "--scope", "orchestration:operate", "--ttl", "30d", "--label", "Rightu", "--token-only"]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("issueT3Token tells apart a missing command and a refused one", { skip: !unix }, async () => {
  const missing = await mkdtemp(join(tmpdir(), "rightu-t3-"));
  const refused = await mkdtemp(join(tmpdir(), "rightu-t3-"));
  try {
    await ownT3(missing, "exit 127\n");
    await assert.rejects(() => issueT3Token(missing), /not installed/);
    await ownT3(refused, "echo a secret reason >&2\nexit 1\n");
    await assert.rejects(
      () => issueT3Token(refused),
      (error: Error) => {
        assert.match(error.message, /did not give access/);
        assert.ok(!error.message.includes("secret"), "the command's output must not be shown");
        return true;
      },
    );
  } finally {
    await rm(missing, { recursive: true, force: true });
    await rm(refused, { recursive: true, force: true });
  }
});

test("issueT3Token reports when t3 printed no token", { skip: !unix }, async () => {
  const home = await mkdtemp(join(tmpdir(), "rightu-t3-"));
  try {
    await ownT3(home, "");
    await assert.rejects(() => issueT3Token(home), /did not give access/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
