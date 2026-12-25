// file write -> decline; then again -> accept -> file_change
import { existsSync, readFileSync } from "node:fs";
import { session, MODELS } from "./lib.mjs";
const who = process.argv[2] ?? "claude"; const s = await session(`t2-${who}`); const path = new URL("../project/notes.txt", import.meta.url);
const threadId = await s.createThread(MODELS[who], "approval-required", `voice deny ${who}`); await s.subscribe(threadId);
let at = await s.sendMsg(threadId, "Use your file writing tool once to create notes.txt containing one line: hello notes. If you are refused, do not retry; just say so in one short sentence.");
let run = await s.newRun(at); let req = await s.pendingReq(at); let a = await s.respond(threadId, req.p.id, { decision: "decline" }); await s.runEnd(run);
s.report({ denied: await s.timing(at, run), fileExists: existsSync(path) });
at = await s.sendMsg(threadId, "Now it is allowed. Create notes.txt with that one line, then say done."); run = await s.newRun(at); req = await s.pendingReq(at);
a = await s.respond(threadId, req.p.id, { decision: "accept" }); const fc = await s.until((e) => e.type === "turn-item.updated" && e.p.type === "file_change" && e.p.status === "completed", 30000, a); await s.runEnd(run);
await new Promise((r) => setTimeout(r, 1500));
s.report({ accepted: await s.timing(at, run), approvalToFileChangeMs: fc.t - a, fileExists: existsSync(path), content: existsSync(path) ? readFileSync(path, "utf8") : null });
s.c.close(); process.exit(0);
