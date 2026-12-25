// running turn -> queue a message -> promote it to a steer
import { session, MODELS } from "./lib.mjs";
const who = process.argv[2] ?? "codex"; const s = await session(`t5-${who}`);
const threadId = await s.createThread(MODELS[who], "approval-required", `voice promote ${who}`); await s.subscribe(threadId);
const at = await s.sendMsg(threadId, "Without tools, write a 900 word story about a lighthouse, in many short paragraphs."); const run = await s.newRun(at); await s.firstText(run);
const qa = await s.sendMsg(threadId, "Stop the story now and finish with exactly the word PINEAPPLE.", { type: "queue_after_active" }); const queued = await s.newRun(qa);
const p = s.now(); await s.c.dispatch({ type: "queued-message.promote-to-steer", threadId, queuedRunId: queued, targetRunId: run }); s.log("PROMOTED ack", s.now() - p);
const end = await s.runEnd(run, 80000); const last = s.seen.filter((e) => e.type === "turn-item.updated" && e.p.type === "assistant_message" && e.p.status === "completed").map((e) => [e.t - p, e.p.text.length, e.p.text.slice(-50)]);
s.report({ timing: await s.timing(at, run), promoteToEndMs: end.t - p, status: end.p.status, last }); await new Promise((r) => setTimeout(r, 1500)); s.c.close(); process.exit(0);
