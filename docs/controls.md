# What you can do by voice

Checked against T3 Code 0.1.17 and OpenCode 2.6.6 on 26 December 2026.

## Works

| Say something like | T3 Code | OpenCode |
| --- | --- | --- |
| "Fix the login bug" in a new thread | yes | yes |
| "Open a new thread in the home folder" | yes. A new folder is added as a project | yes |
| "…with Sonnet on high" | yes | yes |
| "Change the effort to low", "Which model is it using?" | yes | yes |
| "Change the provider to OpenCode Go", "Which DeepSeek providers are there?" | yes | yes |
| "Tell the payments thread to…" | yes | yes |
| "Right now" or "when you're done" for a busy thread | yes | yes |
| "No, not there. In the login thread" | yes | yes |
| "Not like that, do it this way" | yes | yes |
| "Stop" | yes | yes |
| "Forget that last message" before it runs | yes | yes |
| Answering a question | yes | yes |
| "Yes", "no" to a permission | yes | yes |
| "Allow always" | for this thread | for this kind of command in the project, such as every `df`. It asks back first if that can do harm |
| "Allow everything in this thread" | yes | no. It allows the one request |
| "What did it do?", "What's still open?" | yes | yes |
| "Which files changed?" | everything changed in the folder | what the thread changed |
| "Plan first, don't change anything" | yes | yes |
| Rename, archive, bring back, compact | yes | yes |

Bringing back works for threads archived by voice since Rightu started. A thread that is still working has to be stopped before it is archived.

## Not yet

| What | T3 Code | OpenCode |
| --- | --- | --- |
| Undo what the last message did | possible | possible |
| Work in a separate worktree or branch | possible | possible |
| Change the permission mode | possible | possible |
| Run a skill or slash command by its exact name | commands only | possible |
| A folder that is not in your home folder and not a project yet | possible | possible |
| Search old threads by what is in them | possible | titles only |
| Edit a waiting message | possible | no |
| Snooze, pin, mark as done | possible | no |
| Fork a thread | possible | possible |
| Fast mode | possible | no |
| How full the context is | possible | possible |
| Look at the screen or a file you name | possible | possible |
| Always allow something in the whole project | possible | works, see above |
| Open a thread on the screen | no | no |
| Terminals, sharing | needs more access than Rightu asks for | left out on purpose |
