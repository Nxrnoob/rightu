// no model use: inspect feed snapshots, resume, and the last-message fallback
import { connect } from "./t3client.mjs";
const c = await connect(); const t0 = performance.now(); let seq, tid;
c.call("orchestration.subscribeShell", { requestCompletionMarker: true }, (vs) => vs.forEach((v) => { console.log(Math.round(performance.now() - t0) + "ms", v.kind, "bytes", JSON.stringify(v).length, v.kind === "snapshot" ? JSON.stringify({ keys: Object.keys(v), seq: v.snapshot.snapshotSequence, threads: v.snapshot.threads.map((t) => [t.title, t.status, t.pendingRuntimeRequest?.kind ?? null, t.latestVisibleMessage, t.lastError, t.itemCount]), projects: v.snapshot.projects.length }) : ""); if (v.kind === "snapshot" && v.snapshot.threads.length) { seq = v.snapshot.snapshotSequence; tid = v.snapshot.threads.find((t) => t.title.startsWith("shell approval")).id; } })).catch(() => {});
await new Promise((r) => setTimeout(r, 3000));
c.call("orchestration.subscribeShell", { afterSequence: seq - 40, requestCompletionMarker: true }, (vs) => vs.forEach((v) => console.log("resume", v.kind, v.thread?.title ?? "", v.sequence ?? v.throughSequence ?? ""))).catch(() => {});
const a = performance.now(); const p = await c.call("orchestration.getThreadProjection", { threadId: tid, fields: ["messages"] }); console.log("getThreadProjection ms", Math.round(performance.now() - a), "bytes", JSON.stringify(p).length, "last:", p.messages.at(-1)?.role, JSON.stringify(p.messages.at(-1)?.text));
await new Promise((r) => setTimeout(r, 1000)); c.close(); process.exit(0);
