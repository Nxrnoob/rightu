// long answer -> run.interrupt mid-text -> follow-up on the same thread
import { session, MODELS } from "./lib.mjs";
const who = process.argv[2] ?? "claude"; const s = await session(`t3-${who}`);
const threadId = await s.createThread(MODELS[who], "approval-required", `voice cancel ${who}`); await s.subscribe(threadId);
let at = await s.sendMsg(threadId, "Without tools, write a 900 word story about a lighthouse, in many short paragraphs."); let run = await s.newRun(at);
const txt = await s.firstText(run); await new Promise((r) => setTimeout(r, 1000)); const c = await s.interrupt(threadId, run); const end = await s.runEnd(run);
s.report({ firstTextMs: txt.t - at, cancelToStoppedMs: end.t - c, status: end.p.status }); await new Promise((r) => setTimeout(r, 2500));
s.log("text after stop:", s.seen.filter((e) => e.kind === "text-delta" && e.t > end.t).length);
at = await s.sendMsg(threadId, "Reply with just the word: ready"); run = await s.newRun(at); await s.runEnd(run); s.report({ afterCancel: await s.timing(at, run) });
s.c.close(); process.exit(0);
