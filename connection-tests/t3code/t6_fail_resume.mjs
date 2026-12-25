// a failing run (unknown model), then drop the socket and resume from the last sequence
import { session } from "./lib.mjs";
let s = await session("t6-a"); const threadId = await s.createThread({ instanceId: "claudeAgent", model: "no-such-model-xyz" }, "approval-required", "voice fail"); await s.subscribe(threadId);
const at = await s.sendMsg(threadId, "hi"); const run = await s.newRun(at); const end = await s.runEnd(run); s.report({ failed: end.p.status });
const evs = s.seen.filter((e) => e.kind === "event"); const mid = evs[Math.floor(evs.length / 2)].seq; const total = evs.filter((e) => e.seq > mid).length; s.c.close();
const s2 = await session("t6-b"); await s2.subscribe(threadId, mid); s2.report({ resumedAfter: mid, eventsMissed: total, eventsReplayed: s2.seen.filter((e) => e.kind === "event").length, gotSnapshot: s2.seen.some((e) => e.kind === "snapshot") });
s2.c.close(); process.exit(0);
