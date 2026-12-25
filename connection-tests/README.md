# Connection tests

Throwaway scripts that proved, on December 25, 2026, that an outside program can control T3 Code 0.1.17 and OpenCode 2.6.6. Use them as a reference when writing the real connectors. They are not app code.

**Never point these at a T3 Code or OpenCode you are working in.** They start threads and run commands. Start a separate copy with its own data folder and port first.

## T3 Code

- `t3client.mjs`: small client with no dependencies. It reads an access token from a file named `token` one folder up. Never commit that file.
- `lib.mjs`: helpers. Set `PROJECT` to a project id from your test copy.
- `t1` to `t8`: start and approve, deny, cancel, steer, reconnect, and the feed that covers every thread.

Things to remember:

- Final status arrives twice. Match on the run id and announce it once.
- While a thread waits for approval, its status still says `running`.
- The all-threads feed never includes the last message. Fetch it separately.
- That feed can send a second snapshot with no threads in it. Don't let it wipe the saved status.
- To change direction quickly, use `restart_active`. Steering only takes effect much later.

## OpenCode

- `http_test.mjs`, `oc_multi.mjs`: the five abilities, and two sessions on one feed. `env.sh` runs OpenCode with separate folders. Set `TEST_DIR` to an empty test folder with a `project` folder inside it.

Things to remember:

- Shell commands run without asking unless the session is created with an `ask` permission.
- Cancel can leave a background command running. Stop it with `DELETE /api/shell/{id}`.
- A plain deny ends the turn. A deny with a message lets the agent carry on.
- Events missed while disconnected are not sent again. Check for waiting approvals after reconnecting.
