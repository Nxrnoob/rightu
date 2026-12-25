// launchThread -> live events -> approval -> accept -> finish -> follow-up
import { session, MODELS, PROJECT, uid } from "./lib.mjs";
const who = process.argv[2] ?? "claude"; const s = await session(`t1-${who}`);
const threadId = uid(); const sent = s.now();
await s.c.call("orchestration.launchThread", { commandId: uid(), creationSource: "web", threadId, projectId: PROJECT, title: `voice approve ${who}`, modelSelection: MODELS[who], runtimeMode: "approval-required", interactionMode: "default", workspaceStrategy: { type: "root" }, initialMessage: { text: `Use your shell tool to run exactly this command: touch hello-${who}.txt && echo hello-voice. Then say one short sentence.`, attachments: [] } });
s.log("LAUNCHED in", s.now() - sent, threadId); await s.subscribe(threadId);
const req = await s.pendingReq(); await new Promise((r) => setTimeout(r, 1500));
const a = await s.respond(threadId, req.p.id, { decision: "accept" });
const next = await s.until((e) => e.kind === "event" && ["running", "completed"].includes(e.p?.status) && e.type === "turn-item.updated", 30000, a);
const run1 = req.runId; const end = await s.runEnd(run1);
const cmd = s.seen.find((e) => e.t >= a && e.type === "turn-item.updated" && e.p.type === "command_execution" && e.p.status === "completed");
s.report({ approvalToNextItemMs: next.t - a, approvalToCommandDoneMs: cmd ? cmd.t - a : null, launch: await s.timing(sent, run1) });
const f = await s.sendMsg(threadId, "What was the exact text that command printed? Answer in one short sentence, no tools.");
const run2 = await s.newRun(f); await s.runEnd(run2); s.report({ followup: await s.timing(f, run2) });
s.c.close(); process.exit(0);
