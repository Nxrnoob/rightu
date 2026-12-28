## Went differently between two runs

- "Rightu, update the changelog", while the login thread was working. Once it started a new thread, and the other times it went to the login thread.

- "Hey, the guide, did we ever cover Windows in that?" Once it asked the thread, and the other times it answered from what the thread had written.

## Not tested yet

- Many voices. One person recorded 22 sentences, and everything else was typed or spoken by a computer voice.
- A noisy room, a video in the background, and talking over Rightu. These recordings are still missing.
- Real speakers: whether Rightu hears itself.
- A whole spoken conversation on a Mac. The app itself was tried there: the keys, the microphone, the permission, another app in full screen and T3 Code.
- Windows. The app builds there, but nobody has used it there.
- The bubbles with a real microphone and real sessions. They were tried in the real app with pretend sessions and pretend mouse events.
- Going on where a sentence broke off, with the real Sarvam. It was tried with a pretend one.
- The bubbles on Windows and Linux. On Linux, the empty space around them takes clicks.
- Very long threads.
- Allowing something for a whole thread with a real agent in T3 Code.
- Finding an old thread in a full, real OpenCode.
- Whether the Tamil, Telugu, Kannada, Bengali and Marathi sentences sound natural to native speakers.

## A real voice

22 recordings from `npm run record`, by one person with a laptop, in English and in Tamil mixed with English. They were played in real time to all of Rightu, with pretend apps. The recordings and their words are kept on that computer only, in `recordings/results.md`.

| | Open microphone | Key held |
| --- | --- | --- |
| Played | 22 | 13 |
| Did the right thing | 22 | 13 |

| Recording | What happens |
| --- | --- |
| Yes, no, stop, picking an option, "say that again" | Understood |
| A short task, also from two steps away | Sent to the right thread |
| A 27 second task with pauses | Sent as one order |
| Port numbers and file names | Right. "Auth middleware" became "middleware" once |
| Two orders in one go | Both noticed. For the first one it asks which of two threads is meant |
| A new thread with a model and an effort, 28 seconds with ten pauses | One new thread with that model, that effort and only the question |
| Changing the effort | Changed, and nothing sent |
| "Not there, I meant the other thread" | Goes to that thread and asks what it should do |
| Tamil mixed with English | Understood and passed on in English |
| Talking to a friend | Ignored |
| Thinking aloud | Asks "Was that for me?" and does nothing |
| Silence | Nothing heard |

## On real copies of both apps

Done with separate copies of T3 Code 0.1.17 and OpenCode 2.6.6 and real agents, last at 10:29 on 26 December 2026. All of it worked.

| Step | T3 Code | OpenCode |
| --- | --- | --- |
| List the models and their efforts | yes | yes |
| Start a thread when the default variant does not exist | does not happen there | yes |
| Open an empty thread, and send it a first message | yes | yes |
| Change the model or effort, and get an answer with it | yes | yes |
| Start in a folder the app does not know | yes | yes |
| Queue a message for a busy thread, and take it back | yes | yes |
| Stop, without the queued message running later | yes | yes |
| Rename | yes | yes |
| Plan mode on and off | yes | yes |
| Which files changed | yes | yes |
| Archive and bring back | yes | yes |

These sentences went through all of Rightu to both copies, one after the other:

1. "Rightu, open a new thread in T3 Code, but not in the shop folder. Just open it in the uh home folder of this laptop."
2. "Ask it to say hello and nothing else."
3. "Alright, in the OpenCode, can you start a new thread and ask it to say the current free storage in this laptop?"
4. "Then can you change the uh variant to just low?"
5. "Which model is it using now?"
6. "Rename this thread to storage check."
7. "Open a new thread in OpenCode with DeepSeek flash free on max and ask it what two plus two is."
8. "Archive this thread."
9. "Undo that."

"Stop" was also said 0, 0.25, 0.7 and 1.5 seconds after a new thread was ordered. The thread never started, or was stopped.

## What was compared

| Question | Tried | Result |
| --- | --- | --- |
| Which way of listening gets mixed speech right? | 12 sentences | Hindi mode 11, automatic mode 8. Both are used, for different things |
| Is somebody talking to Rightu or not? | 151 sentences written by Helium, Luna and DeepSeek | 93% told apart. The list of sentences was not kept |
| Which model writes the best instructions? | 28 spoken requests | Gemma 4: 28. DeepSeek V4.1 Flash: 27. Sarvam 105B Conversations: 20. Gemma 4 is used |
| | 14 spoken requests | Sarvam 105B: 8 |
| Why are numbers read in Hindi? | One sentence with three language settings | The voice setting decides. Every sentence now has its own language |
| Which voices work? | All 238 for the seven languages, those for Hindi and English with a line in each | All of them. 409 of 429 lines came back word for word. How they sound was not judged |
| Can it be stopped from saying "full stop"? | Ten sentences with dots in them | It never said it. The cause is still unknown |

## Simulated developers

Helium, Luna and DeepSeek played nine developers who talked to Rightu, and then gave it a score.

| | First round | Second round |
| --- | --- | --- |
| Sentences | 61 | 56 |
| "Say it again" | 10 | 0 |
| Average score of 10 | 3.9 | 3.4 |

Two of them tried a third time and gave 8 and 4. These talks themselves were deleted together with the test copies. New ones will be kept.

## What the reviews found

Claude Opus checked the work three times on 26 December. Everything below was worked on afterwards. What is still open is at the top of this page.

**First, while the new controls were written (15)**

1. Answering "which project?" lost the task.
2. Answering "which effort?" could change the wrong model.
3. "High" on a new OpenCode thread said that it can't find the model.
4. An effort for a model without efforts was dropped silently.
5. Changing the model of a busy T3 Code thread lost the message.
6. A new T3 Code thread with an effort lost fast mode.
7. Naming a model failed in a new T3 Code.
8. A message for a busy OpenCode thread interrupted it.
9. After "stop", T3 Code went on with the queued messages.
10. "New" was missed in most Indian languages.
11. A model was ignored when it was named together with a question.
12. An opened thread was forgotten after its model was changed.
13. The home folder could not be chosen with 40 or more projects.
14. Models for a new OpenCode folder came from the wrong place.
15. The effort was missed for some agents in T3 Code.

**Second, against the list of requests (16)**

1. "Stop" could archive the thread.
2. A plain yes could allow the whole thread.
3. An order for an unknown thread went to the current one.
4. Changing the effort was sent to the agent as work.
5. The word "new" anywhere switched off the settings.
6. "Not there" moved the wrong order.
7. An order moved off a busy thread ran in both.
8. OpenCode got an old order again.
9. After "open a new thread", the next sentence always went there.
10. Other folders became the current project.
11. The named app was ignored when a thread matched.
12. Ordinary work was taken for a control, such as "fix the build".
13. T3 Code ran a stopped order later.
14. Old OpenCode threads could not be found.
15. Smaller ones: bringing back the wrong thread, archiving after a remark to a friend, losing work after a yes, interrupting instead of waiting.
16. Noise could still be heard as words.

**Third, after those were fixed (13)**

1. "This one" sent something the user never said.
2. "Kill the old server" stopped the agent.
3. Any folder in a sentence was taken as the place to work.
4. "Change the font size to medium" changed the effort.
5. "Bring back" was always about an archived thread.
6. "The same" meant nothing to another thread.
7. It didn't say when an order could not be taken back.
8. Taking back a message could remove one that the user had typed.
9. "The worker thread" was taken for the name of a thread.
10. "Rename it to useAuth" renamed the thread.
11. Some clear requests got "I didn't get that".
12. "Make some room" opened a new thread.
13. Asking how things are going used up the opened thread.

**Found with a real voice (7)**

1. Recordings longer than about 18 seconds lost their end.
2. That lost end could show up at the start of the next sentence.
3. Half a sentence was carried out when somebody stopped to think.
4. Thinking on aloud was taken for a yes to "Was that for me?".
5. "Open the sidekick thread" was sent to the agent as work.
6. Two orders were cut into four, and an open question about the first one was forgotten.
7. One misheard Hindi word made the whole answer Hindi.

**Found while this page was made (5)**

1. "Haan" was heard as "T3 Code".
2. "Delete everything in the build folder" went to another project that had mentioned a build.
3. "Set the thinking indicator to low opacity" changed the effort.
4. "इसका variant high कर दो" was ignored in a conversation.
5. "Put a delete this thread button in the menu" was refused.
