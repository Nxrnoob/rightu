# To do

## Seamless conversation

You talk about the work, and never have to say which app or thread you mean.

Example:

1. "In T3 Code, open the sidekick project and add the new recording screen."
2. Later: "Did it install on my Pixel with adb?"
3. Rightu knows this is about the thread from step 1, reads it or asks it, and answers.

What it needs:

- [ ] Follow-ups go to the thread they are about, without its name, its project or the app
- [ ] This works by subject too, also after talking about something else in between
- [ ] Progress and questions work the same way as new orders
- [ ] The same in every app Rightu connects to
- [ ] When two threads fit equally well, one short question. It never guesses with work
- [ ] It says which thread it used, so a wrong one is noticed at once
- [ ] Tested with long conversations across several threads and both apps

## Next

- [x] A first start that explains Rightu to somebody new, step by step
- [x] Test with real voice recordings (`npm run record`)
- [ ] Record the three that are missing: noise, a video, and talking over Rightu
- [ ] Shorter answers to "how is everything going?" when there are many threads
- [ ] Find out where the spoken "full stop" comes from
- [x] New look for the widget: a bubble for every session
- [x] Rightu's voice cuts out when sound arrives late, or when it hears itself
- [ ] Listening on a poor connection: what the user says is still sent as plain sound, twice
- [ ] On Linux, the empty space around the bubbles takes clicks
- [ ] Try very long threads, and see what gets lost
- [ ] Native speakers check the Tamil, Telugu, Kannada, Bengali and Marathi lines

## Other coding tools

T3 Code already brings Claude Code, Codex, OpenCode, Grok Build, Antigravity, Kiro, Pi, Muse Code, fx, GitHub Copilot and every agent that speaks ACP. These are for people who use the tools without T3 Code.

- [ ] Codex: `codex app-server` has threads, permissions, questions, a message while it works, stopping and forking
- [ ] Claude Code in a terminal: hooks tell when it is done and can answer a permission, and a channel can send it messages

## Later

- [ ] Undo the last change by voice
- [ ] Change a message that is still waiting
- [ ] Start a thread in its own worktree or branch
- [ ] The controls that are still missing, listed in [controls.md](controls.md)
- [x] Try the app itself on a Mac
- [ ] Have a whole spoken conversation on a Mac
- [ ] Try it on Windows
- [ ] Demo video and the update form for the hackathon
