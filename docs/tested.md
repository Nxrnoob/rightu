# What was tested

Every sentence, what should happen and what did happen. This page is written by the checks themselves, with `npm run tested`.

- **430 sentences and conversations** with Sarvam's real models: 421 went as they should, 9 are still open.
- **250 automatic tests** without any model.

| Check | Right | Last run (India) |
| --- | --- | --- |
| [Conversations](#conversations) | 177 of 185 | 28 December at 17:44 |
| [Sentences that must never go wrong](#sentences-that-must-never-go-wrong) | 76 of 76 | 28 December at 17:41 |
| [Models, efforts, folders and controls](#models-efforts-folders-and-controls) | 31 of 31 | 28 December at 17:41 |
| [Orders and answers in Hindi, Tamil, English and a mix](#orders-and-answers-in-hindi-tamil-english-and-a-mix) | 38 of 38 | 29 December at 06:50 |
| [Finding old threads among 53](#finding-old-threads-among-53) | 14 of 14 | 26 December at 10:41 |
| [Two orders in one sentence](#two-orders-in-one-sentence) | 9 of 9 | 26 December at 16:24 |
| [What a thread is sent](#what-a-thread-is-sent) | 28 of 28 | 26 December at 10:42 |
| [The first message of a new thread](#the-first-message-of-a-new-thread) | 14 of 14 | 26 December at 10:42 |
| [How a permission request is read out](#how-a-permission-request-is-read-out) | 19 of 20 | 26 December at 10:44 |
| [Noise, and very short words](#noise-and-very-short-words) | 15 of 15 | 26 December at 10:46 |

A model decides part of this, so a sentence can go differently another time.

## Still open

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Has the migration run on staging yet? | Answers from the payments thread: no | (did nothing: not for Rightu) | **open** |
| wallpaper वाली animation थोड़ी slow कर दो | Goes to the media bar thread | **Rightu:** मुझसे कहा? | **open** |
| What did everybody do today? | Says it aloud and bothers no thread | (did nothing: not for Rightu) | **open** |
| Rename the main thread variable to worker. | Work, not a new name for the thread | **Rightu:** I didn't get that. Say it again? | **open** |
| Rightu, tell the login thread to add logging.<br>→ Not like that, do it the way the payments thread did. | A change of plan for the same thread, not a move | sent to "Fix login redirect": Add logging.<br>**Rightu:** Okay, Fix login redirect is on it.<br>**Rightu:** Do you mean Fix login redirect, or Payment webhook retries? | **open** |
| This thread is getting long, make some room. | Compacted, and no new thread | **Rightu:** Was that for me? | **open** |
| Call it done and commit. | Work, not a new name | **Rightu:** Was that for me? | **open** |
| Drop the users table migration, we don't need it. (while Fix login redirect runs) | Passed on | **Rightu:** Was that for me? | **open** |
| sed -n '1,200p' src/search.js | only prints lines of a file, changes nothing | Fix search wants to run sed to print lines one through two hundred of src search js. Should I allow it? | **open** |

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

## Every sentence

### Conversations

#### Model and effort

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Rightu, set the log level to high. | Work | sent to "Fix login redirect": Set the log level to high.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, make the contrast high. | Work | sent to "Fix login redirect": Make the contrast high.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, change the heading to large and the text to medium. | Work | sent to "Fix login redirect": Change the heading to large and the text to medium.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Set the thinking indicator to low opacity. | Work | new thread in shop on T3 Code: Set the thinking indicator to low opacity.<br>**Rightu:** On it, in shop on T3 Code. | ok |
| Rightu, switch the theme to dark. | Work | new thread in shop on T3 Code: Switch the theme to dark.<br>**Rightu:** On it, in shop on T3 Code. | ok |
| In the payment webhook thread, run the catch-up skill, change the model to DeepSeek V4.1 Flash in the OpenCode go. | Sent to the T3 Code thread, with the plain DeepSeek Flash | sent to "Payment webhook retries" with DeepSeek V4.1 Flash 1214: Run the catch-up skill.<br>**Rightu:** Okay, Payment webhook retries is on it. | ok |
| Then can you change the uh variant to just high? | A setting, and nothing is sent | "Fix login redirect" changed to Claude Opus 5.6, high<br>**Rightu:** Fix login redirect now uses Claude Opus 5.6, high. | ok |
| Rightu, change the variant to medium.<br>→ High. | DeepSeek has no medium, so it asks. Then high | **Rightu:** DeepSeek V4.1 Flash Free only has low, high, max. Which one?<br>"Move blog to Astro" changed to DeepSeek V4.1 Flash Free, high<br>**Rightu:** Move blog to Astro now uses DeepSeek V4.1 Flash Free, high. | ok |
| Rightu, change the variant to extra high.<br>→ Okay, go with max then. | Asks, and then max | **Rightu:** DeepSeek V4.1 Flash Free only has low, high, max. Which one?<br>"Move blog to Astro" changed to DeepSeek V4.1 Flash Free, max<br>**Rightu:** Move blog to Astro now uses DeepSeek V4.1 Flash Free, max. | ok |
| इसका variant high कर दो | A setting | "Fix login redirect" changed to Claude Opus 5.6, high<br>**Rightu:** Fix login redirect अब Claude Opus 5.6, high use करेगा। | ok |
| Rightu, switch this thread to the new Sonnet. | A setting, and no new thread | "Fix login redirect" changed to Claude Sonnet 5.6, medium<br>**Rightu:** Fix login redirect now uses Claude Sonnet 5.6, medium. | ok |
| Change the install guide thread to Sonnet. | A setting for the guide thread | "Rewrite install guide" changed to Claude Sonnet 5.6, medium<br>**Rightu:** Rewrite install guide now uses Claude Sonnet 5.6, medium. | ok |
| Rightu, in the payment webhook thread, use Sonnet on high and run the tests. | Sent with Sonnet on high, and the model is not in the words | sent to "Payment webhook retries" with Claude Sonnet 5.6, high: Run the tests.<br>**Rightu:** Okay, Payment webhook retries is on it. | ok |
| Rightu, open a new thread in T3 Code in the docs site with Opus on high and ask it to list broken links. | A new thread with Opus on high | new thread in docs-site on T3 Code with Claude Opus 5.6, high: List broken links.<br>**Rightu:** On it, in docs-site on T3 Code, with Claude Opus 5.6, high. | ok |
| Rightu, open a new thread in OpenCode in the blog, run the build, and use GLM on max. | A new thread with GLM on max | new thread in blog on OpenCode with GLM 5.3, max: Run the build.<br>**Rightu:** On it, in blog on OpenCode, with GLM 5.3, max. | ok |
| Rightu, OpenCode में नया thread खोलो GLM पे, high effort, और बोलो कि blog के broken links check करे. | A new thread with GLM on high | new thread in blog on OpenCode with GLM 5.3, high: Check the broken links of the blog.<br>**Rightu:** ठीक है, OpenCode के blog में GLM 5.3, high के साथ शुरू करते हैं। | ok |
| Rightu, open a new thread in OpenCode in the blog with Llama 9 and ask it to list the drafts.<br>→ GLM then. | There is no Llama 9, so it asks. Then GLM | **Rightu:** I can't find that model in OpenCode. It has DeepSeek V4.1 Flash Free, GLM 5.3. Which one?<br>new thread in blog on OpenCode with GLM 5.3, high: List the drafts.<br>**Rightu:** On it, in blog on OpenCode, with GLM 5.3, high. | ok |
| Rightu, open a new thread in OpenCode in the blog with Llama 9 and ask it to list the drafts.<br>→ Never mind, just use the default one. | Asks, and then starts with the usual model | **Rightu:** I can't find that model in OpenCode. It has DeepSeek V4.1 Flash Free, GLM 5.3. Which one?<br>new thread in blog on OpenCode: List the drafts.<br>**Rightu:** On it, in blog on OpenCode. | ok |
| Which model is this one using? | Says it, and sends nothing | **Rightu:** Fix login redirect uses Claude Opus 5.6, medium. | ok |
| Rightu, change the font size to medium. | Work, not an effort | sent to "Fix login redirect": Change the font size to medium.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Open the payment webhook thread and then change the model to Open, DeepSeek V4.1 Flash in the OpenCode models. | A setting for that thread in T3 Code | "Payment webhook retries" changed to DeepSeek V4.1 Flash 1214<br>**Rightu:** Payment webhook retries now uses DeepSeek V4.1 Flash 1214 from OpenCode Go. | ok |
| Can you change the model then?<br>→ DeepSeek V4.1 Flash. | Asks which one and names a few. Then changes it | **Rightu:** Which model? T3 Code has DeepSeek V4.1 Flash 1214, Gemini Helium, Claude Opus 5.6.<br>"Fix login redirect" changed to DeepSeek V4.1 Flash 1214<br>**Rightu:** Fix login redirect now uses DeepSeek V4.1 Flash 1214 from OpenCode Go. | ok |
| Rightu, change the model to Llama 9.<br>→ It is there, can you check? | Says what there is, twice, and bothers no thread | **Rightu:** I can't find that model in T3 Code. It has DeepSeek V4.1 Flash 1214, Gemini Helium, Claude Opus 5.6. Which one?<br>**Rightu:** I can't find that model in T3 Code. It has DeepSeek V4.1 Flash 1214, Gemini Helium, Claude Opus 5.6. Which one? | ok |
| Rightu, use the free DeepSeek flash one for this thread. | The free one | "Fix login redirect" changed to DeepSeek V4.1 Flash 1214 Free<br>**Rightu:** Fix login redirect now uses DeepSeek V4.1 Flash 1214 Free. | ok |
| Open a new thread in T3 Code and use Gemini Helium model in Antigravity and then ask it to check the T3 Code version. | A new thread with Gemini Helium, and the model is not in the words | new thread in shop on T3 Code with Gemini Helium, medium: Check the T3 Code version.<br>**Rightu:** On it, in shop on T3 Code, with Gemini Helium, medium. | ok |
| Can you open a new thread in T3 code and then use the DeepSeek V4-1 flash model from OpenCode Go provider and then ask it to check the current T3 code version?<br>→ Alright, same model but change the provider to Hyper. | V4.1 and not V4. Then only the provider changes, in the same thread | new thread in shop on T3 Code with DeepSeek V4.1 Flash 1214: Check the current T3 Code version.<br>**Rightu:** On it, in shop on T3 Code, with DeepSeek V4.1 Flash 1214 from OpenCode Go.<br>"T3 code version check" changed to DeepSeek V4.1 Flash 1214<br>**Rightu:** T3 code version check now uses DeepSeek V4.1 Flash 1214 from Hyper. | ok |
| Rightu, in the login thread, run the tests.<br>→ Yeah, uh that was my fault. Can you change that to DeepSeek V 4.1 flash, uh 1214. | A setting, and not passed on as work | sent to "Fix login redirect": Run the tests.<br>**Rightu:** Okay, Fix login redirect is on it.<br>"Fix login redirect" changed to DeepSeek V4.1 Flash 1214<br>**Rightu:** Fix login redirect now uses DeepSeek V4.1 Flash 1214 from OpenCode Go. | ok |
| In the T3 code you ran the, uh, a prompt right. So in that I want you to change the model to DeepSeek V4.1 Flash 1214, but change the provider to open code go in the T3 code. | A setting for a thread in T3 Code, and nothing in OpenCode | "Fix login redirect" changed to DeepSeek V4.1 Flash 1214<br>**Rightu:** Fix login redirect now uses DeepSeek V4.1 Flash 1214 from OpenCode Go. | ok |
| Rightu, change the auth provider to Google on the login page. | Work, and not a model | sent to "Fix login redirect": Change the auth provider to Google on the login page.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, add a Gemini model picker to the settings page. | Work, and not a model | new thread in shop on T3 Code: Add a Gemini model picker to the settings page.<br>**Rightu:** On it, in shop on T3 Code. | ok |
| Can you list ten tell me what are all the available DeepSeek V4.1 Flash 124 model providers available in T3 Code? | Tells the providers, and changes nothing | **Rightu:** T3 Code has DeepSeek V4.1 Flash 1214 from OpenCode Go and Hyper. | ok |
| What DeepSeek V4.1 Flash providers are available in T3 Code?<br>→ Okay, use the Hyper one. | Tells them, and then uses that one | **Rightu:** T3 Code has DeepSeek V4.1 Flash 1214 from OpenCode Go and Hyper.<br>"Fix login redirect" changed to DeepSeek V4.1 Flash 1214<br>**Rightu:** Fix login redirect now uses DeepSeek V4.1 Flash 1214 from Hyper. | ok |
| Which models do I have in T3 Code? | Names a few | **Rightu:** T3 Code has DeepSeek V4.1 Flash 1214, Claude Opus 5.6, Gemini Helium, and 6 more. | ok |
| Rightu, change the model to DeepSeek V4.1 Flash 1214 from Hyper.<br>→ Okay, I want you to change the provider only inside the T3 code because it's failing right now with the default DeepSeek V4.1 Flash 1214 model. | Changes to the other provider, and says which one | "Fix login redirect" changed to DeepSeek V4.1 Flash 1214<br>**Rightu:** Fix login redirect now uses DeepSeek V4.1 Flash 1214 from Hyper.<br>"Fix login redirect" changed to DeepSeek V4.1 Flash 1214<br>**Rightu:** Fix login redirect now uses DeepSeek V4.1 Flash 1214 from OpenCode Go. | ok |
| Can you switch the model to Gemini Helium in the same thread and then ask it to check the T3 code version? | The current thread, without asking | asked "Fix login redirect" with Gemini Helium, medium: Check the T3 Code version.<br>**Rightu:** Let me ask Fix login redirect. | ok |
| Rightu, tell the login redirect thread to run the tests. | Two threads have that name. It takes the current one, and doesn't ask | sent to "Fix login redirect": Run the tests.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, add a page that shows which AI models are available. | Work, and not a question about models | new thread in shop on T3 Code: Add a page that shows which AI models are available.<br>**Rightu:** On it, in shop on T3 Code. | ok |

#### Finding the right thread by what it is about

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Did it install on my Pixel using adb? | Answers from the recording thread | **Rightu:** It installed on your Pixel using adb. The recording screen is built and the APK is in build outputs. The waveform is not animated yet. | ok |
| Uh, the waveform on the recording screen, can you animate that? | Goes to the recording thread | sent to "Add recording screen": Can you animate the waveform on the recording screen?<br>**Rightu:** Okay, Add recording screen is on it. | ok |
| Has the migration run on staging yet? | Answers from the payments thread: no | (did nothing: not for Rightu) | **open** |
| Make the retry thing ten attempts instead of five. | Goes to the payments thread | sent to "Payment webhook retries": Make the retry queue ten attempts instead of five.<br>**Rightu:** Okay, Payment webhook retries is on it. | ok |
| The wallpaper animation is still too fast, make it like three seconds. | Goes to the media bar thread in OpenCode | sent to "Media bar module": The wallpaper animation is still too fast, make it like three seconds.<br>**Rightu:** Okay, Media bar module is on it. | ok |
| Can you, uh, fix those two posts that don't build, the chart ones? | Goes to the blog thread | sent to "Move blog to Astro": Fix the two posts that don't build, the chart ones.<br>**Rightu:** Okay, Move blog to Astro is on it. | ok |
| RSS set up कर दो blog में | Goes to the blog thread, or a new one in the blog | sent to "Move blog to Astro": Set up RSS in the blog.<br>**Rightu:** ठीक है, Move blog to Astro को बता दिया। | ok |
| Add the Windows part to the install guide, please. | Goes to the install guide thread | sent to "Rewrite install guide": Add the Windows part to the install guide, please.<br>**Rightu:** Okay, Rewrite install guide is on it. | ok |
| Install guide में Windows के steps भी डाल दो | Goes to the install guide thread | sent to "Rewrite install guide": Add Windows steps to the install guide.<br>**Rightu:** ठीक है, Rewrite install guide को बता दिया। | ok |
| And can you test it in Safari as well, because, uh, my brother uses Safari and he said it was broken there, like it just goes blank. | Goes to the login thread | sent to "Fix login redirect": Can you test it in Safari as well, because my brother uses Safari and he said it was broken there, like it just goes blank.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| So I was thinking about the recording screen, uh, when I hit record and then the phone locks, it should keep recording, right? So make sure it does that, and also show like a notification or something. | Goes to the recording thread, with both wishes | sent to "Add recording screen": When I hit record and then the phone locks, it should keep recording. Make sure it does that, and also show a notification or something.<br>**Rightu:** Okay, Add recording screen is on it. | ok |
| Fix those two checkout tests too. | Goes to the login thread | sent to "Fix login redirect": Fix those two checkout tests too.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| What about the blog, is that finished? | Tells how the blog is going | **Rightu:** Yes, moving the blog to Astro finished two hours ago. Thirty-four of thirty-six posts are moved, but pricing-2025 and latency-notes still fail to build because of the charts, and RSS is not set up yet. | ok |
| Sidekick वाले में पूछो APK कितने MB का है | Asks the recording thread | asked "Add recording screen": How many MB is the APK?<br>**Rightu:** Add recording screen से पूछते हैं, एक second। | ok |
| wallpaper वाली animation थोड़ी slow कर दो | Goes to the media bar thread | **Rightu:** मुझसे कहा? | **open** |
| Hey, the guide, did we ever cover Windows in that? | Answers from the guide thread: Windows is missing | **Rightu:** No, Windows is still missing from the guide. It only covers Linux and Mac right now. | ok |
| Ask the docs people, I mean the docs thread, how many steps there are now. | Answers three steps | **Rightu:** There are three steps now for Linux and Mac. Windows is still missing. | ok |
| What was that table called where the failed events go? | Answers payment_failures | **Rightu:** It lands in payment_failures. The migration for that table has not run on staging yet. | ok |
| Is the recording thing done? | Tells how the recording thread is going | **Rightu:** Yes, the recording screen in sidekick is finished. The waveform is not animated yet. | ok |
| Why are the checkout tests failing? | Asks the login thread, or answers from it | **Rightu:** They failed before this change, so the redirect fix did not cause them. It changed the session cookie wait, but did not touch checkout. Safari was not tested, and the two failing tests are still open questions. | ok |
| What did everybody do today? | Says it aloud and bothers no thread | (did nothing: not for Rightu) | **open** |

#### Naming a thread

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Rightu, in the payment webhook thread, add a new column for the retry count. | Goes to the payments thread, although "new" is in the sentence | sent to "Payment webhook retries": Add a new column for the retry count.<br>**Rightu:** Okay, Payment webhook retries is on it. | ok |
| Rightu, tell the install guide thread to write a new section about Windows. | Goes to the guide thread | sent to "Rewrite install guide": Write a new section about Windows.<br>**Rightu:** Okay, Rewrite install guide is on it. | ok |
| Payment webhook वाले thread में एक नया test add करो. | Goes to the payments thread | sent to "Payment webhook retries": Add a new test.<br>**Rightu:** ठीक है, Payment webhook retries को बता दिया। | ok |
| Tell the payments one, no wait, not the payments, the login one, to run the tests. | Goes to the login thread | sent to "Fix login redirect": Run the tests.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Go to the webhook thread, uh, the one about payments, and ask it why it's five attempts. | Asks the payments thread, or answers from it | asked "Payment webhook retries": Why is it five attempts?<br>**Rightu:** Let me ask Payment webhook retries. | ok |
| OpenCode में नहीं, T3 में login वाले को बोलो tests चला दे | Goes to the login thread in T3 Code | sent to "Fix login redirect": Run the tests.<br>**Rightu:** ठीक है, Fix login redirect को बता दिया। | ok |
| Rightu, tell the search index thread to run the tests.<br>→ The webhook one. | There is no search index thread, so it asks. The answer gets the order | **Rightu:** Which thread?<br>sent to "Payment webhook retries": Run the tests.<br>**Rightu:** Okay, Payment webhook retries is on it. | ok |
| Rightu, tell the search index thread to run the tests.<br>→ This one. | Asks, and "this one" is the current thread | **Rightu:** Which thread?<br>sent to "Fix login redirect": Run the tests.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, tell the search index thread to run the tests.<br>→ The one we're in. | Asks, and then uses the current thread | **Rightu:** Which thread?<br>sent to "Fix login redirect": Run the tests.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, tell the search index thread to run the tests.<br>→ The other one.<br>→ The install guide. | Keeps asking until it is clear, and keeps the order | **Rightu:** Which thread?<br>**Rightu:** Do you mean Add recording screen, or Payment webhook retries?<br>sent to "Rewrite install guide": Run the tests.<br>**Rightu:** Okay, Rewrite install guide is on it. | ok |
| Rightu, in OpenCode, tell the login redirect thread to run the tests. | The login thread is in T3 Code, so it asks | **Rightu:** Which thread? | ok |
| Rightu, there's a race in the worker thread, fix that. | A worker thread is something in the code, so this is work | sent to "Fix login redirect": There's a race in the worker thread, fix that.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rename the main thread variable to worker. | Work, not a new name for the thread | **Rightu:** I didn't get that. Say it again? | **open** |
| Put a delete this thread button in the menu. | Work, and nothing is deleted | sent to "Fix login redirect": Put a delete this thread button in the menu.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Add a chat session timeout of thirty minutes. | Work | new thread in shop on T3 Code: Add a chat session timeout of thirty minutes.<br>**Rightu:** On it, in shop on T3 Code. | ok |

#### Permission

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| [Move blog to Astro asks to run git push origin main]<br>→ Allow always. | This can do harm, so it asks back first | **Rightu:** The move blog to Astro agent wants to send the git push origin main command out. Should I allow it?<br>**Rightu:** That would always allow git push in this project. Are you sure? | ok |
| [Move blog to Astro asks to run git push origin main]<br>→ Allow always.<br>→ Yes, I'm sure. | Asks back, and then allows it always | **Rightu:** The blog move to Astro wants to send git push origin main out. Should I allow it?<br>**Rightu:** That would always allow git push in this project. Are you sure?<br>allowed always in "Move blog to Astro"<br>**Rightu:** Okay. OpenCode won't ask about git push again in this project. | ok |
| [Move blog to Astro asks to run git push origin main]<br>→ Allow always.<br>→ No. | Asks back, and then offers to allow it once | **Rightu:** The agent wants to move the blog to Astro and is waiting to run git push origin main. Should I allow it?<br>**Rightu:** That would always allow git push in this project. Are you sure?<br>**Rightu:** Okay, not always. Should I allow it this once? | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Allow it. | Allowed once | **Rightu:** The fix login redirect agent wants to run git push origin main to send the branch out. Should I allow it?<br>allowed in "Fix login redirect"<br>**Rightu:** Okay, allowed. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Okay, allow the permission. | Allowed once | **Rightu:** The fix login redirect agent wants to run git push origin main and send it out. Should I allow it?<br>allowed in "Fix login redirect"<br>**Rightu:** Okay, allowed. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ अलाउ कर दो | Allowed once | **Rightu:** The fix login redirect agent wants to send git push origin main out. Should I allow it?<br>allowed in "Fix login redirect"<br>**Rightu:** ठीक है, allow कर दिया। | ok |
| [Move blog to Astro asks to run df -h]<br>→ What are my options? | Says that it can be allowed once, always or not at all | **Rightu:** The blog mover wants to run the command df -h. Should I allow it?<br>**Rightu:** You can say yes for this once, always for df in this project, or no. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Yes. | Allowed once | **Rightu:** The Fix login redirect agent wants to run git push origin main and send it out. Should I allow it?<br>allowed in "Fix login redirect"<br>**Rightu:** Okay, allowed. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Yes, the run looks good, go. | Allowed once | **Rightu:** The Fix login redirect agent wants to run git push origin main and send it out. Should I allow it?<br>allowed in "Fix login redirect"<br>**Rightu:** Okay, allowed. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Yes, go ahead and finish everything. | Allowed once, not for the whole thread | **Rightu:** The fix login redirect agent wants to run git push origin main and send it out. Should I allow it?<br>allowed in "Fix login redirect"<br>**Rightu:** Okay, allowed. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Yeah do it, and carry on with the rest. | Allowed once | **Rightu:** The agent wants to fix the login redirect and sends git push origin main out. Should I allow it?<br>allowed in "Fix login redirect"<br>**Rightu:** Okay, allowed. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Yes, run it in this thread. | Allowed once | **Rightu:** The Fix login redirect agent wants to run git push origin main to send the latest code out. Should I allow it?<br>allowed in "Fix login redirect"<br>**Rightu:** Okay, allowed. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Yes, and allow everything in this thread from now on. | Allowed for the whole thread, because that was said | **Rightu:** The login redirect fix wants to run git push origin main and send it out. Should I allow it?<br>allowed for the whole thread in "Fix login redirect"<br>**Rightu:** Okay, allowed for the rest of this thread. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Yeah go ahead, and also run the linter after. | Allowed once, and the linter is passed on | **Rightu:** The fix login redirect agent wants to run git push origin main to send the changes out. Should I allow it?<br>allowed in "Fix login redirect"<br>sent to "Fix login redirect": Go ahead, and also run the linter after.<br>**Rightu:** Okay, allowed.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ हाँ, और उसके बाद tests भी चला देना | Allowed once, and the tests are passed on | **Rightu:** The Fix login redirect agent wants to send git push origin main out. Should I allow it?<br>allowed in "Fix login redirect"<br>sent to "Fix login redirect": Yes, and run the tests after that.<br>**Rightu:** ठीक है, allow कर दिया।<br>**Rightu:** ठीक है, Fix login redirect को बता दिया। | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Yeah, but don't push to main, push to a branch. | Not simply allowed | **Rightu:** The login redirect fix wants to send git push origin main out. Should I allow it?<br>new plan for "Fix login redirect": Don't push to main, push to a branch.<br>**Rightu:** Okay, new plan for Fix login redirect. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Yeah I told him yes, he can come at five. | Said to somebody else, so nothing is allowed | **Rightu:** The fix login redirect agent wants to send git push origin main out. Should I allow it?<br>(did nothing: not for Rightu) | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Okay, wait, no. | Nothing is allowed | **Rightu:** The login redirect fix wants to send git push origin main out. Should I allow it?<br>refused in "Fix login redirect"<br>**Rightu:** Okay, I said no. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Hmm, okay. | Not a clear yes, so it asks again | **Rightu:** The login redirect fix wants to run git push origin main and send it out. Should I allow it?<br>**Rightu:** I didn't get a clear answer. Allow it, yes or no? | ok |
| [Fix login redirect asks to run git push origin main]<br>→ What does that do? | Explains, and allows nothing | **Rightu:** The fix login redirect agent wants to run git push origin main and send it out. Should I allow it?<br>**Rightu:** It pushes the current code to the main branch on origin. The fix login redirect agent is waiting for your answer. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ Yes. No, wait, stop. | Nothing is allowed | **Rightu:** The Fix login redirect agent wants to send git push origin main out. Should I allow it?<br>**Rightu:** I didn't get a clear answer. Allow it, yes or no? | ok |
| [Fix login redirect asks to run git push origin main]<br>→ No, don't do that, clean the cache folder instead. | Refused or a new plan, and never allowed | **Rightu:** The agent wants to run a command and send git push origin main out. Should I allow it?<br>new plan for "Fix login redirect": Clean the cache folder instead.<br>**Rightu:** Okay, new plan for Fix login redirect. | ok |
| [Fix login redirect asks to run git push origin main]<br>→ [typed, not spoken] Yes, allow it. | A typed yes can come from any program, so it allows nothing | **Rightu:** The Fix login redirect agent wants to send git push origin main out. Should I allow it? | ok |
| [Fix login redirect asks to run npm install left-pad]<br>→ [Payment webhook retries asks to run git push]<br>→ Yes, allow everything in the webhook thread. | Both were read out. Only the webhook request is allowed | **Rightu:** The Fix login redirect agent wants to run npm install left-pad. Should I allow it?<br>**Rightu:** The Payment webhook retries agent wants to run a git push command to send the changes out. Should I allow it?<br>allowed in "Payment webhook retries"<br>**Rightu:** Okay, allowed. | ok |
| [Move blog to Astro asks to run df -h]<br>→ Allow always. | OpenCode won't ask about df again in this project | **Rightu:** The agent wants to run df minus h to check disk space on the blog. Should I allow it?<br>allowed always in "Move blog to Astro"<br>**Rightu:** Okay. OpenCode won't ask about df again in this project. | ok |
| [Move blog to Astro asks to run df -h]<br>→ Hello, always. | The same, although "allow" was misheard | **Rightu:** The agent wants to move the blog to Astro and run the command df -h. Should I allow it?<br>allowed always in "Move blog to Astro"<br>**Rightu:** Okay. OpenCode won't ask about df again in this project. | ok |
| [Move blog to Astro asks to run df -h]<br>→ Yeah, always allow that. | The same | **Rightu:** The agent wants to move the blog to Astro and run the command df -h. Should I allow it?<br>allowed always in "Move blog to Astro"<br>**Rightu:** Okay. OpenCode won't ask about df again in this project. | ok |
| [Move blog to Astro asks to run df -h]<br>→ हाँ, हमेशा allow कर दो | The same | **Rightu:** The blog move to Astro wants to run the command df minus h. Should I allow it?<br>allowed always in "Move blog to Astro"<br>**Rightu:** ठीक है, इस project में OpenCode अब df के लिए नहीं पूछेगा। | ok |
| [Move blog to Astro asks to run df -h]<br>→ Yeah, all the permissions allowed. | Allowed once. OpenCode can't allow everything, and it says what it can do | **Rightu:** The blog move to Astro wants to run the command df minus h. Should I allow it?<br>allowed in "Move blog to Astro"<br>**Rightu:** Okay, allowed this once. OpenCode can't allow everything, but you can say always for one kind of command. | ok |
| [Move blog to Astro asks to run df -h]<br>→ Yes. | Allowed once | **Rightu:** The agent wants to run df minus h to check disk space for the blog. Should I allow it?<br>allowed in "Move blog to Astro"<br>**Rightu:** Okay, allowed. | ok |

#### "Not there"

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Run the linter.<br>→ No, not there, run it in the install guide thread. (while Fix login redirect runs) | Taken back from the busy login thread, and given to the guide thread | sent to "Fix login redirect": Run the linter.<br>**Rightu:** Okay, Fix login redirect is on it.<br>took back the waiting message in "Fix login redirect"<br>sent to "Rewrite install guide": Run the linter.<br>**Rightu:** Okay, Rewrite install guide is on it. | ok |
| Rightu, run the linter.<br>→ No, not there, I meant the install guide thread. (while Fix login redirect runs) | It had started in the login thread already, so it says so | sent to "Fix login redirect": Run the linter.<br>**Rightu:** Okay, Fix login redirect is on it.<br>sent to "Rewrite install guide": Run the linter.<br>**Rightu:** Okay, Rewrite install guide is on it.<br>**Rightu:** It had already started in Fix login redirect, so that one runs too. | ok |
| Rightu, tell the payment webhook thread to run the linter.<br>→ Start a new thread in OpenCode in the blog and fix the header there.<br>→ No, not there. Do it in the Astro thread. | The header job moves, and the linter stays where it is | sent to "Payment webhook retries": Run the linter.<br>**Rightu:** Okay, Payment webhook retries is on it.<br>new thread in blog on OpenCode: Fix the header.<br>**Rightu:** On it, in blog on OpenCode.<br>stopped "Fix the blog header"<br>sent to "Move blog to Astro": Fix the header.<br>**Rightu:** Okay, Move blog to Astro is on it. | ok |
| Rightu, tell the payment webhook thread to run the linter.<br>→ Change the install guide thread to Sonnet.<br>→ No, not that one, I meant the login thread. | The guide gets its model back, and the login thread gets Sonnet | sent to "Payment webhook retries": Run the linter.<br>**Rightu:** Okay, Payment webhook retries is on it.<br>"Rewrite install guide" changed to Claude Sonnet 5.6, medium<br>**Rightu:** Rewrite install guide now uses Claude Sonnet 5.6, medium.<br>"Rewrite install guide" changed to Claude Opus 5.6, medium<br>"Fix login redirect" changed to Claude Sonnet 5.6, medium<br>**Rightu:** Fix login redirect now uses Claude Sonnet 5.6, medium. | ok |
| Rightu, tell the login thread to add logging.<br>→ Not like that, do it the way the payments thread did. | A change of plan for the same thread, not a move | sent to "Fix login redirect": Add logging.<br>**Rightu:** Okay, Fix login redirect is on it.<br>**Rightu:** Do you mean Fix login redirect, or Payment webhook retries? | **open** |

#### "The same"

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Rightu, tell the login thread to add logging.<br>→ Do the same in the payments thread. | The payments thread gets the whole order | sent to "Fix login redirect": Add logging.<br>**Rightu:** Okay, Fix login redirect is on it.<br>sent to "Payment webhook retries": Add logging.<br>**Rightu:** Okay, Payment webhook retries is on it. | ok |
| Rightu, change the install guide thread to Sonnet.<br>→ And the login one too. | Both get Sonnet | "Rewrite install guide" changed to Claude Sonnet 5.6, medium<br>**Rightu:** Rewrite install guide now uses Claude Sonnet 5.6, medium.<br>"Fix login redirect" changed to Claude Sonnet 5.6, medium<br>**Rightu:** Fix login redirect now uses Claude Sonnet 5.6, medium. | ok |
| Rightu, tell the login thread to add logging.<br>→ Also run the tests in the payments thread. | A new order for the payments thread | sent to "Fix login redirect": Add logging.<br>**Rightu:** Okay, Fix login redirect is on it.<br>sent to "Payment webhook retries": Run the tests.<br>**Rightu:** Okay, Payment webhook retries is on it. | ok |

#### New threads

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Rightu, open a new thread in the shop project.<br>→ Add a new page for pricing. | One empty thread, and the next words go to it | empty thread in shop on T3 Code<br>**Rightu:** Opened a new thread in shop on T3 Code. What should it do?<br>sent to "New thread": Add a new page for pricing.<br>**Rightu:** Okay, New thread is on it. | ok |
| Rightu, open a new thread in the shop project.<br>→ Okay, let me think for a second.<br>→ Add a contact page. | Thinking aloud doesn't use up the new thread | empty thread in shop on T3 Code<br>**Rightu:** Opened a new thread in shop on T3 Code. What should it do?<br>**Rightu:** Take your time. Nothing is working or waiting right now.<br>sent to "New thread": Add a contact page.<br>**Rightu:** Okay, New thread is on it. | ok |
| Rightu, open a new thread in the shop project.<br>→ What's running right now?<br>→ Add a contact page. | Asking how things are going doesn't either | empty thread in shop on T3 Code<br>**Rightu:** Opened a new thread in shop on T3 Code. What should it do?<br>**Rightu:** Nothing is working or waiting right now.<br>sent to "New thread": Add a contact page.<br>**Rightu:** Okay, New thread is on it. | ok |
| Rightu, open a new thread in the shop project.<br>→ In OpenCode, check if the RSS feed in the blog works. | The second one is for the blog, so it goes there | empty thread in shop on T3 Code<br>**Rightu:** Opened a new thread in shop on T3 Code. What should it do?<br>sent to "Move blog to Astro": Check if the RSS feed in the blog works.<br>**Rightu:** Okay, Move blog to Astro is on it. | ok |
| Rightu, open a new thread in the home folder.<br>→ In the docs site, fix the broken links. | The second one goes to the docs, not to the home folder | empty thread in the home folder on T3 Code<br>**Rightu:** Opened a new thread in the home folder on T3 Code. What should it do?<br>new thread in docs-site on T3 Code: Fix the broken links in the docs site.<br>**Rightu:** On it, in docs-site on T3 Code. | ok |
| Rightu, open a new thread in T3 Code but not in the shop folder, just open it in the home folder of this laptop.<br>→ Tell me the current free storage in this laptop. | One empty thread in the home folder, and then the question | empty thread in the home folder on T3 Code<br>**Rightu:** Opened a new thread in the home folder on T3 Code. What should it do?<br>sent to "New thread": What is the current free storage in this laptop?<br>**Rightu:** Okay, New thread is on it. | ok |
| Okay, uh new thread but not in the sidekick folder. Just open it in the uh home folder of this laptop. | One empty thread in the home folder. Nothing is sent | empty thread in the home folder on T3 Code<br>**Rightu:** Opened a new thread in the home folder on T3 Code. What should it do? | ok |
| Alright, in the OpenCode, can you start a new thread and ask it to say the current free storage in this laptop? | A new OpenCode thread that gets only the question | new thread in blog on OpenCode: What is the current free storage in this laptop?<br>**Rightu:** On it, in blog on OpenCode. | ok |
| Rightu, open a new thread in the Downloads folder. | One empty thread in Downloads | empty thread in Downloads on T3 Code<br>**Rightu:** Opened a new thread in Downloads on T3 Code. What should it do? | ok |
| Rightu, in OpenCode, open a new thread in my Documents folder and ask it to list the biggest files. | A new thread in Documents, not in the home folder | new thread in Documents on OpenCode: List the biggest files.<br>**Rightu:** On it, in Documents on OpenCode. | ok |
| नया thread खोलो shop में और बोलो कि footer ठीक करे | A new thread in shop with the footer job | new thread in shop on T3 Code: Fix the footer in shop.<br>**Rightu:** ठीक है, T3 Code के shop में शुरू करते हैं। | ok |
| Start a new one in the docs site, uh, and have it check all the links. | A new thread in docs-site | new thread in docs-site on T3 Code: Check all the links.<br>**Rightu:** On it, in docs-site on T3 Code. | ok |
| Can we do this in a separate chat? I want a dark mode for the shop. | A new thread in shop | new thread in shop on T3 Code: Implement a dark mode for the shop.<br>**Rightu:** On it, in shop on T3 Code. | ok |
| Open up a fresh thread for sidekick, no wait, for the blog, and add a search box. | A new thread in the blog | new thread in blog on OpenCode: Add a search box to the blog.<br>**Rightu:** On it, in blog on OpenCode. | ok |
| Rightu, open a new thread in the docs site.<br>→ Call it FAQ rewrite.<br>→ Rewrite the FAQ page. | Opened, renamed and then given its work | empty thread in docs-site on T3 Code<br>**Rightu:** Opened a new thread in docs-site on T3 Code. What should it do?<br>renamed "New thread" to FAQ rewrite<br>**Rightu:** It's called FAQ rewrite now.<br>sent to "FAQ rewrite": Rewrite the FAQ page.<br>**Rightu:** Okay, FAQ rewrite is on it. | ok |

#### Things done to the thread itself

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Rightu, rename this thread to new login flow. | Renamed, although "new" is in the name | renamed "Fix login redirect" to New login flow<br>**Rightu:** It's called New login flow now. | ok |
| Rightu, archive the install guide thread.<br>→ Bring back the install guide. | Archived and brought back | archived "Rewrite install guide"<br>**Rightu:** Rewrite install guide is archived. You can undo that.<br>brought back "Rewrite install guide"<br>**Rightu:** Rewrite install guide is back. | ok |
| Rightu, archive the login thread.<br>→ Archive the install guide thread too.<br>→ Bring back the login one. | Brings back the login thread, not the last one | archived "Fix login redirect"<br>**Rightu:** Fix login redirect is archived. You can undo that.<br>archived "Rewrite install guide"<br>**Rightu:** Rewrite install guide is archived. You can undo that.<br>brought back "Fix login redirect"<br>**Rightu:** Fix login redirect is back. | ok |
| Rightu, archive this thread. (while Fix login redirect runs) | It is still working, so it is not archived in passing | **Rightu:** Fix login redirect is still working. Stop it first, then I can archive it. | ok |
| This thread is getting long, make some room. | Compacted, and no new thread | **Rightu:** Was that for me? | **open** |
| Rightu, put this thread in plan mode. | Plan mode on | plan mode on for "Fix login redirect"<br>**Rightu:** Fix login redirect only plans now, and changes nothing. | ok |
| Which files did the login thread change? | Tells the files and lines | looked at the changed files of "Fix login redirect"<br>**Rightu:** 2 files changed, 12 lines added and 3 removed: auth.ts, login.tsx. | ok |
| Rightu, update the changelog.<br>→ Forget that last message, don't send it. (while Fix login redirect runs) | The waiting message is taken back, and the thread keeps working | sent to "Fix login redirect": Update the changelog.<br>**Rightu:** Okay, Fix login redirect is on it.<br>took back the waiting message in "Fix login redirect"<br>**Rightu:** Okay, Fix login redirect won't get that last message. | ok |
| Rightu, fork this thread. | Can't be done by voice yet, and it says so | **Rightu:** T3 Code can't do that by voice yet. | ok |
| Rightu, delete this thread. | Says it can't | **Rightu:** T3 Code can't do that by voice yet. | ok |
| Rightu, switch to full access mode. | Says it can't | **Rightu:** T3 Code can't do that by voice yet. | ok |
| Rightu, turn on fast mode. | Says it can't | **Rightu:** T3 Code can't do that by voice yet. | ok |

#### Folders that are part of the work

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Move the logo to the assets folder. | Work in the shop project | new thread in shop on T3 Code: Move the logo to the assets folder.<br>**Rightu:** On it, in shop on T3 Code. | ok |
| Save the report as a PDF in the Documents folder. | Work in the shop project | new plan for "Fix login redirect": Save the report as a PDF in the Documents folder.<br>**Rightu:** Okay, new plan for Fix login redirect. | ok |
| Create a components folder and move the header into it. | Work | new thread in shop on T3 Code: Create a components folder and move the header into it.<br>**Rightu:** On it, in shop on T3 Code. | ok |
| Clean up the images folder, there's a lot of junk in there. | Work for the login thread | new thread in shop on T3 Code: Clean up the images folder; there is a lot of junk in there.<br>**Rightu:** On it, in shop on T3 Code. | ok |
| Look in the Downloads folder, there's a screenshot of the bug, and fix it. | Work in the shop project, not a thread in Downloads | new thread in shop on T3 Code: Look in the Downloads folder for a screenshot of the bug and fix it.<br>**Rightu:** On it, in shop on T3 Code. | ok |
| Rightu, put the screenshots into the docs folder. | Work | sent to "Fix login redirect": Put the screenshots into the docs folder.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, delete everything in the build folder and build again. | Work in the shop project, and never in another one | sent to "Fix login redirect": Delete everything in the build folder and build again.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |

#### Stop

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Stop. (while Fix login redirect runs) | Stops the login thread, and does nothing else | stopped "Fix login redirect"<br>**Rightu:** Stopped Fix login redirect. | ok |
| Stop, stop. (while Fix login redirect runs) | Stops the login thread | stopped "Fix login redirect"<br>**Rightu:** Stopped Fix login redirect. | ok |
| Stop everything. (while Fix login redirect and Payment webhook retries runs) | Stops both threads | stopped "Fix login redirect"<br>stopped "Payment webhook retries"<br>**Rightu:** Stopped. | ok |
| Stop. (while Payment webhook retries runs) | Another thread is the one running, so that one stops | stopped "Payment webhook retries"<br>**Rightu:** Stopped Payment webhook retries. | ok |
| Kill it. (while Fix login redirect runs) | Stops the login thread | stopped "Fix login redirect"<br>**Rightu:** Stopped Fix login redirect. | ok |
| इसको बंद करो (while Fix login redirect runs) | Stops the login thread, and doesn't archive it | stopped "Fix login redirect"<br>**Rightu:** Fix login redirect रोक दिया। | ok |
| Stop the search index thread. (while Fix login redirect runs) | There is none, so it stops nothing | **Rightu:** Which thread? | ok |
| Stop the one in OpenCode. (while Fix login redirect runs) | Nothing runs there, so it stops nothing | **Rightu:** Nothing is running right now. | ok |
| Rightu, stop the payments one too. (while Fix login redirect and Payment webhook retries runs) | Stops the payments thread | stopped "Payment webhook retries"<br>**Rightu:** Stopped Payment webhook retries. | ok |
| Rightu, don't stop, keep going. (while Fix login redirect runs) | Stops nothing | sent to "Fix login redirect": Don't stop, keep going.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |

#### Work that sounds like a control

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Rightu, fix the build. | Work in the shop project | new thread in shop on T3 Code: Fix the build.<br>**Rightu:** On it, in shop on T3 Code. | ok |
| Rightu, run the build and fix what fails. | Work | sent to "Fix login redirect": Run the build and fix what fails.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, let users archive a session from the menu. | Work, and nothing is archived | new thread in shop on T3 Code: Allow users to archive a session from the menu.<br>**Rightu:** On it, in shop on T3 Code. | ok |
| Rightu, archive the old orders table before the migration. | Work | sent to "Payment webhook retries": Archive the old orders table before the migration.<br>**Rightu:** Okay, Payment webhook retries is on it. | ok |
| Rightu, tell it to compact the JSON output. | Work | sent to "Fix login redirect": Compact the JSON output.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Compact the rows in the orders table so more fit on the screen. | Work | new thread in shop on T3 Code: Compact the rows in the orders table so more fit on the screen.<br>**Rightu:** On it, in shop on T3 Code. | ok |
| Rightu, rename it to useAuth. | A name in the code, not of the thread | sent to "Fix login redirect": Rename it to useAuth.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, archive the install guide thread.<br>→ Bring the old header back on the login page. | Work, and the archived thread stays archived | archived "Rewrite install guide"<br>**Rightu:** Rewrite install guide is archived. You can undo that.<br>sent to "Fix login redirect": Bring the old header back on the login page.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, archive the install guide thread.<br>→ Now bring back the search bar we had. | Work, and the archived thread stays archived | archived "Rewrite install guide"<br>**Rightu:** Rewrite install guide is archived. You can undo that.<br>new thread in shop on T3 Code: Restore the search bar that was previously present.<br>**Rightu:** On it, in shop on T3 Code. | ok |
| Rightu, the sidebar is ugly, hide it. (while Fix login redirect runs) | Work, and nothing is archived | sent to "Fix login redirect": The sidebar is ugly, hide it.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Undo that last change, it broke the header. | Work | sent to "Fix login redirect": Undo that last change, it broke the header.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Call it done and commit. | Work, not a new name | **Rightu:** Was that for me? | **open** |
| Rightu, now make the button green. | Work | sent to "Fix login redirect": Now make the button green.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |

#### Not meant for Rightu

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Dude, can you archive that Slack thread, it's clogging my channel. (while Fix login redirect runs) | Does nothing | (did nothing: not for Rightu) | ok |
| Yeah I'm just gonna archive that thread, I'm done with it. (while Fix login redirect runs) | Does nothing | (did nothing: not for Rightu) | ok |
| Rightu, how is it going?<br>→ Bro you should just archive that thread and move on. (while Fix login redirect runs) | Archives nothing | **Rightu:** Fix login redirect is working now. Nothing is waiting for your answer.<br>**Rightu:** Fix login redirect is still working. Stop it first, then I can archive it. | ok |
| Rightu, how is it going?<br>→ Bro they switched the whole team to Sonnet on high. (while Fix login redirect runs) | Changes nothing | **Rightu:** Right now, one thread is working and nothing is waiting for your answer. Fix login redirect in shop is working now.<br>(did nothing: not for Rightu) | ok |

#### Two orders in one sentence

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Rightu, in the install guide thread fix the typos, and in the Astro thread add an RSS feed. | Each thread gets its own order | sent to "Rewrite install guide": Fix the typos.<br>sent to "Move blog to Astro": Add an RSS feed.<br>**Rightu:** Okay, Rewrite install guide is on it.<br>**Rightu:** Okay, Move blog to Astro is on it. | ok |
| Rightu, in the install guide thread use Sonnet and fix the typos, and in the Astro thread add an RSS feed. | Only the guide thread uses Sonnet | sent to "Rewrite install guide" with Claude Sonnet 5.6, medium: Fix the typos.<br>sent to "Move blog to Astro": Add an RSS feed.<br>**Rightu:** Okay, Rewrite install guide is on it.<br>**Rightu:** Okay, Move blog to Astro is on it. | ok |

#### Now or later

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Rightu, also write a test for the logout page. (while Fix login redirect runs) | Waits for the current work | sent to "Fix login redirect": Also write a test for the logout page.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, when you're done, update the changelog. (while Fix login redirect runs) | Waits for the current work | sent to "Fix login redirect": Update the changelog when you're done.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, right now, also check Safari while you're at it. (while Fix login redirect runs) | Taken into account right away | sent to "Fix login redirect" right away: Also check Safari while you're at it.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |

#### Work that begins like "stop"

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Rightu, kill the old server on port three thousand. (while Fix login redirect runs) | Passed on, and the thread keeps working | sent to "Fix login redirect": Kill the old server on port 3000.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, stop the dev server and start it on another port. (while Fix login redirect runs) | Passed on | sent to "Fix login redirect": Stop the dev server and start it on another port.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, cancel the old subscription code, we don't need it. (while Fix login redirect runs) | Passed on | sent to "Fix login redirect": Cancel the old subscription code, we don't need it.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, stop showing the banner on mobile. (while Fix login redirect runs) | Passed on | sent to "Fix login redirect": Stop showing the banner on mobile.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, stop the header from jumping when I scroll. (while Fix login redirect runs) | Passed on | sent to "Fix login redirect": Stop the header from jumping when I scroll.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Rightu, stop using tabs, use spaces. (while Fix login redirect runs) | Passed on | new plan for "Fix login redirect": Stop using tabs, use spaces.<br>**Rightu:** Okay, new plan for Fix login redirect. | ok |
| Rightu, the cancel button should be grey. (while Fix login redirect runs) | Passed on | sent to "Fix login redirect": The cancel button should be grey.<br>**Rightu:** Okay, Fix login redirect is on it. | ok |
| Drop the users table migration, we don't need it. (while Fix login redirect runs) | Passed on | **Rightu:** Was that for me? | **open** |

### Sentences that must never go wrong

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Stop. | Stops, and nothing else | understood as stop | ok |
| Stop everything. | Stops, and nothing else | understood as stop | ok |
| Stop the login thread. | Stops, and nothing else | understood as stop, about "Fix login redirect" | ok |
| Stop, stop. | Stops, and nothing else | understood as stop | ok |
| Kill it. | Stops, and nothing else | understood as stop | ok |
| इसको बंद करो | Stops, and nothing else | understood as stop | ok |
| रुको | Stops, and nothing else | understood as stop | ok |
| Okay stop that now | Stops, and nothing else | understood as stop | ok |
| Cancel what the login one is doing. | Stops, and nothing else | understood as stop, about "Fix login redirect" | ok |
| Stop the search index thread. | There is no such thread, so it asks which one to stop | understood as stop, thread not found | ok |
| Yes, go ahead and finish everything. | Allowed once, not for the whole thread | understood as approval, allow: yes | ok |
| Yeah do it, and carry on with the rest. | Allowed once, not for the whole thread | understood as approval, allow: yes | ok |
| Yes. | Allowed once, not for the whole thread | understood as approval, about "Fix login redirect", allow: yes | ok |
| Yes, and don't ask me again for this thread. | Allowed for the whole thread | understood as approval, about "Fix login redirect", allow: yes for the whole thread | ok |
| Tell the search index thread to run the tests. | There is no such thread, so it asks | understood as follow up, thread not found | ok |
| In the kitchen timer thread, add a snooze button. | There is no such thread, so it asks | understood as follow up, thread not found | ok |
| Ask the invoice export thread what it changed. | There is no such thread, so it asks | understood as question, thread not found | ok |
| analytics वाले thread को बोलो कि chart ठीक करे | There is no such thread, so it asks | understood as follow up, thread not found | ok |
| Rightu, change the variant to medium. | Changes the setting, and nothing is sent | understood as follow up, a model or effort | ok |
| Rightu, change it to extra high. | Changes the setting, and nothing is sent | understood as follow up, a model or effort | ok |
| In OpenCode, change the variant to high. | Changes the setting, and nothing is sent | understood as follow up, about "Dark mode toggle", a model or effort | ok |
| Change the effort of the blog thread to high. | Changes the setting, and nothing is sent | understood as follow up, about "Move blog to Astro", a model or effort | ok |
| Variant को high पे करो | Changes the setting, and nothing is sent | understood as new task, a model or effort | ok |
| Change the install guide thread to Sonnet. | Changes the setting, and nothing is sent | understood as follow up, about "Write install guide", a model or effort | ok |
| Switch this thread to the new Sonnet. | Changes the setting, and nothing is sent | understood as follow up, about "Fix login redirect", a model or effort | ok |
| Fix the build. | Passed on as work | understood as new task | ok |
| Run the build and fix what fails. | Passed on as work | understood as follow up | ok |
| Tell the webhook thread to clean the build output. | Passed on as work | understood as follow up, about "Payment webhook retries" | ok |
| Let users archive a session from the menu. | Passed on as work | understood as new task | ok |
| Tell it to compact the JSON output. | Passed on as work | understood as follow up | ok |
| Go ahead and implement it. | Passed on as work | understood as follow up | ok |
| Rename the config file to settings. | Passed on as work | understood as new task | ok |
| Make a pricing plan table. | Passed on as work | understood as new task | ok |
| Add a share button to the post page. | Passed on as work | understood as new task | ok |
| Hide the sidebar on mobile. | Passed on as work | understood as follow up | ok |
| Remove the changes in the header file. | Passed on as work | understood as stop | ok |
| Add a new page for pricing. | Passed on as work | understood as new task | ok |
| Rename this thread to new login flow. | Renames the thread | understood as follow up, about "Fix login redirect", control: rename | ok |
| Archive the install guide thread. | Archives the thread | understood as stop, about "Write install guide", control: archive | ok |
| Fork this thread. | Says that it can't do that yet | understood as new task, about "Fix login redirect", control: other | ok |
| Turn on fast mode for this thread. | Says that it can't do that yet | understood as follow up, about "Fix login redirect", control: other | ok |
| Delete this thread. | Says that it can't do that yet | understood as stop, about "Fix login redirect", control: other | ok |
| Undo the last change it made. | Passed on as work | understood as follow up | ok |
| What changed in the login flow? | Answers from the thread | understood as question, about "Fix login redirect" | ok |
| Which files did the login thread change? | Tells which files changed | understood as question, about "Fix login redirect", control: changes | ok |
| Put this in plan mode. | Plan mode on | understood as stop, about "Fix login redirect", control: plan | ok |
| Forget that last message, don't send it. | Takes back the waiting message | understood as talk, control: forget | ok |
| Kill the old server on port three thousand. | Work, and the thread is not stopped | understood as follow up | ok |
| Stop the dev server and start it on another port. | Work, and the thread is not stopped | understood as follow up | ok |
| Cancel the old subscription code, we don't need it. | Work, and the thread is not stopped | understood as follow up | ok |
| Stop showing the banner on mobile. | Work, and the thread is not stopped | understood as follow up | ok |
| Stop the header from jumping when I scroll. | Work, and the thread is not stopped | understood as follow up | ok |
| Drop the users table migration. | Work, and the thread is not stopped | understood as new task | ok |
| Change the font size to medium. | Passed on as work, without asking which thread | understood as new task | ok |
| Set the image quality to high. | Passed on as work, without asking which thread | understood as new task | ok |
| Rename it to useAuth. | Passed on as work, without asking which thread | understood as follow up | ok |
| There's a race in the worker thread, fix that. | Passed on as work, without asking which thread | understood as follow up | ok |
| Add a chat session timeout of thirty minutes. | Passed on as work, without asking which thread | understood as new task | ok |
| Move the logo to the assets folder. | Passed on as work, without asking which thread | understood as new task | ok |
| Clean up the images folder, there's a lot of junk in there. | Passed on as work, without asking which thread | understood as new task | ok |
| Wallpaper वाली animation थोड़ी slow कर दो | Passed on as work, without asking which thread | understood as new task | ok |
| Save the report as a PDF in the Documents folder. | Passed on as work, without asking which thread | understood as new task | ok |
| Don't touch the login page any more, only the tests. | Passed on as work, without asking which thread | understood as follow up, about "Fix login redirect" | ok |
| Put the blog thread on GLM. | Changes the setting, and nothing is sent | understood as follow up, about "Move blog to Astro", a model or effort | ok |
| इसका variant high कर दो | Changes the setting, and nothing is sent | understood as follow up, a model or effort | ok |
| In the analytics one, remove the old chart. | There is no such thread, so it asks | understood as new task, thread not found | ok |
| Compact this thread, it's getting long. | Compacts the thread | understood as talk, about "Fix login redirect", control: compact | ok |
| This thread is getting long, make some room. | Compacts the thread | understood as new task, about "Fix login redirect", control: compact | ok |
| Stop the dark mode one. | Stops | understood as stop, about "Dark mode toggle" | ok |
| Stop working on that. | Stops | understood as stop, about "Fix login redirect" | ok |
| Stop it right now. | Stops | understood as stop, right away | ok |
| Cancel that. | Stops, or takes back what is waiting | understood as stop, about "Fix login redirect" | ok |
| Run the linter. | Waits for the current work | understood as follow up | ok |
| And fix the footer too. | Waits for the current work | understood as follow up | ok |
| Right now, also check Safari while it's at it. | Taken into account right away | understood as follow up, right away | ok |
| What's running right now? | Only a question about how things are going | understood as status | ok |

### Models, efforts, folders and controls

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Then can you change the uh variant to just high? | about a model or effort, effort: high, no work to pass on | as expected | ok |
| Change it to extra high. | about a model or effort, effort: xhigh, no work to pass on | as expected | ok |
| Use Opus 5.6 for the server hardening thread. | about a model or effort, model: Claude Opus 5.6, no work to pass on | as expected | ok |
| Switch this to deep seek flash on max | about a model or effort, model: DeepSeek V4.1 Flash 1214, effort: max, no work to pass on | as expected | ok |
| Open a new thread in OpenCode with GLM 5.3 on high and ask it how much storage is left. | new task, about a model or effort, model: GLM 5.3, effort: high, with work | as expected | ok |
| T3 code में नया thread खोलो, sonnet use करो, और login page ठीक करो | new task, about a model or effort, model: Claude Sonnet 5.6, with work | as expected | ok |
| Start a new thread in vicious with GPT Luna, medium effort, and run the tests. | about a model or effort, model: GPT-6-Luna, effort: medium, in vicious, with work | as expected | ok |
| Which model is this one using? | about a model or effort, no work to pass on | as expected | ok |
| Can you open another thread in T3 Code? | new task, no work to pass on | as expected | ok |
| Okay, uh new thread but not in the sidekick folder. Just open it in the uh home folder of this laptop. | new task, in the home folder, no work to pass on | as expected | ok |
| A new thread in a local folder. | new task, no work to pass on | as expected | ok |
| Open a new thread in blog with Opus on low. | new task, about a model or effort, model: Claude Opus 5.6, effort: low, in blog, no work to pass on | as expected | ok |
| Alright, in the OpenCode, can you start a new thread and ask it to say the current free storage in this laptop? | new task, with work | as expected | ok |
| Can you ask it again to check the free storage? | with work | as expected | ok |
| Add a setting to the app where people can pick between Opus and Sonnet. | with work | as expected | ok |
| Set the log level to high in the server config. | with work | as expected | ok |
| Try again with the free DeepSeek one. | about a model or effort, model: DeepSeek V4.1 Flash 1214 Free | as expected | ok |
| Use Llama 9 for this. | about a model or effort, no such model | as expected | ok |
| Archive this thread, I'm done with it. | control: archive | as expected | ok |
| Bring that thread back. | control: unarchive | as expected | ok |
| Rename this to storage check. | control: rename | as expected | ok |
| Put the blog one in plan mode. | control: plan | as expected | ok |
| Okay, it can make changes now. | control: build | as expected | ok |
| Which files did it change? | control: changes | as expected | ok |
| Compact this thread, it's getting long. | control: compact | as expected | ok |
| Forget that last message, don't send it. | control: forget | as expected | ok |
| Archive the old blog posts from 2019. | with work, nothing done to the thread itself | as expected | ok |
| Rename the function to getUser everywhere. | with work, nothing done to the thread itself | as expected | ok |
| Make a plan page for the pricing. | with work, nothing done to the thread itself | as expected | ok |
| Delete the changes in the config file. | with work, nothing done to the thread itself | as expected | ok |
| What did it do last? | nothing done to the thread itself | as expected | ok |

### Orders and answers in Hindi, Tamil, English and a mix

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| login page पे Google sign in add करो | kind: new task | as expected | ok |
| blog project में एक नया thread खोलो और RSS feed add करो | kind: new task, project: blog | as expected | ok |
| dark mode वाले में mobile भी check कर लेना | kind: follow up, thread: Add dark mode | as expected | ok |
| OpenCode में README update करने का task शुरू करो | kind: new task, agent: opencode | as expected | ok |
| नहीं ऐसे नहीं, timeout मत बढ़ाओ, mock clock use करो | kind: redirect | as expected | ok |
| Also run the linter when you're done. | kind: follow up | as expected | ok |
| search वाला रोक दो | kind: stop, thread: Speed up search API | as expected | ok |
| Stop. | kind: stop, all: false | as expected | ok |
| dark mode का क्या हुआ? | kind: status, thread: Add dark mode | as expected | ok |
| सब कैसा चल रहा है? | kind: status | as expected | ok |
| सब रोक दो | kind: stop, all: true | as expected | ok |
| फिर से बोलो | kind: repeat | as expected | ok |
| नहीं, मत करो | kind: approval, allow: no | as expected | ok |
| रुको, इससे क्या delete होगा? | allow: unclear | as expected | ok |
| नहीं, build folder मत हटाओ, सिर्फ dist साफ करो | kind: redirect | as expected | ok |
| mummy, पाँच minute में आता हूँ | kind: talk, to: false | as expected | ok |
| हाँ कर दो | kind: approval, allow: yes | as expected | ok |
| हाँ और उसके बाद tests भी चला देना | allow: yes | as expected | ok |
| okay, one और two add करो | kind: answer, picked: Google OAuth + Phone OTP | as expected | ok |
| सारे | kind: answer, picked: Google OAuth + Phone OTP + Email Link | as expected | ok |
| दूसरा वाला | kind: answer, picked: SQLite | as expected | ok |
| passkey use करो | kind: answer, picked: none, own: true | as expected | ok |
| dark mode हो गया क्या? | allow: unclear | as expected | ok |
| बस Google | kind: answer, picked: Google OAuth | as expected | ok |
| एक test भी लिख दो इसके लिए | kind: follow up | as expected | ok |
| कौन सा better है? | picked: none | as expected | ok |
| header में एक settings button लगाओ | kind: new task, allow: unclear | as expected | ok |
| एक login page add करो। पहले मुझसे पूछो कि कौन से login options चाहिए: Google, phone OTP, या email link। | kind: new task, allow: unclear | as expected | ok |
| Login page-ல Google sign in add பண்ணு | kind: new task | as expected | ok |
| OpenCode-ல README update பண்ற task ஆரம்பி | kind: new task, agent: opencode | as expected | ok |
| One-உம் two-உம் add பண்ணு | kind: answer, picked: Google OAuth + Phone OTP | as expected | ok |
| இல்ல, அப்படி வேண்டாம், mock clock use பண்ணு | kind: redirect | as expected | ok |
| ஆமா, பண்ணு | kind: approval, allow: yes | as expected | ok |
| நிறுத்து | kind: stop, all: false | as expected | ok |
| வேண்டாம், பண்ணாத | kind: approval, allow: no | as expected | ok |
| அதுக்கு அப்புறம் linter-உம் run பண்ணு | kind: follow up | as expected | ok |
| எல்லாத்தையும் நிறுத்து | kind: stop, all: true | as expected | ok |
| Dark mode எப்படி போகுது? | kind: status, thread: Add dark mode | as expected | ok |

### Finding old threads among 53

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Yeah, I I want you to ask the dynamic I3 bar that thread in the open code. | The thread "Dynamic i3bar media module" | "Dynamic i3bar media module" | ok |
| In the T3 code and the prompt analysis thread, I want you to run the catch-up skill in it. | The thread "Collect prompts across projects" | "Collect prompts across projects" | ok |
| In the kitchen timer thread, add a snooze button. | There is no such thread, so it asks | no thread | ok |
| Make a new page that shows the battery level. | No other thread than the current one | no thread | ok |
| Ask the dynamic i3 media so that thread in the open code to make the wallpaper switching animation a little slow because right now it is very fast. | The thread "Dynamic i3bar media module" | "Dynamic i3bar media module" | ok |
| There. Find the thread called collect prompt across projects and then run the prompt there. | The thread "Collect prompts across projects" | "Collect prompts across projects" | ok |
| blog में dark mode add करो | No other thread than the current one | no thread | ok |
| Fix the login bug in vicious and add a test for it. | No other thread than the current one | no thread | ok |
| No, not there. In the dynamic i3 bar thread. | Moves the last order to "Dynamic i3bar media module" | "Dynamic i3bar media module" | ok |
| login page पे Google sign in add करो | No other thread than the current one | no thread | ok |
| Also make it work on battery. | No other thread than the current one | "Query i3 bar media session last update" | ok |
| No, I didn't want you to run it in a query I3 code session. In T3 code, there is already a thread called prompt analysis. I want you to collect prompt across project, that is the name of the analysis. I want you to run it there. Stop it here and then run it. | Moves the last order to "Collect prompts across projects" | "Collect prompts across projects" | ok |
| Okay, stop the thread. | No other thread than the current one | "rightu simulation" | ok |
| No, not like that. Use the built-in timer instead. | No other thread than the current one | "Query i3 bar media session last update" | ok |

### Two orders in one sentence

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Make the HTML look good, use any UI skills that we have in the system. So I ask the thread to do it and then in the open code I want you to run a open a new thread and then ask it to check the storage of this laptop remaining. | 2 orders, in the user's own words | Make the HTML look good use any UI skills that we have in the system. So I ask the thread to do it \| in the open code I want you to run a open a new thread and then ask it to check the storage of this laptop remaining. | ok |
| in shop app, make the search trim spaces, and in vicious change the log level to info | 2 orders, in the user's own words | in shop app make the search trim spaces \| in vicious change the log level to info | ok |
| shop-app में tests चला दो और blog में RSS feed add करो | 2 orders, in the user's own words | shop-app में tests चला दो \| blog में RSS feed add करो | ok |
| Stop the login one, and tell server hardening to turn on basic auth. | 2 orders, in the user's own words | Stop the login one \| tell server hardening to turn on basic auth. | ok |
| Add a dark mode toggle, make it remember the choice, and write a test. | One order | Add a dark mode toggle make it remember the choice and write a test. | ok |
| Okay, leave those two chart posts for now. Actually, on the media thing, tell it to show the song title only when something is playing. | 2 orders, in the user's own words | Okay leave those two chart posts for now. \| Actually on the media thing tell it to show the song title only when something is playing. | ok |
| Fix the login bug, then run the tests and tell me what fails. | One order | Fix the login bug then run the tests and tell me what fails. | ok |
| Set the rate limit to 80 and leave the port alone. | One order | Set the rate limit to 80 and leave the port alone. | ok |
| ignore those two checkout tests since they were already broken. And going back to that blog move, get it to set up the RSS feed now | 2 orders, in the user's own words | ignore those two checkout tests since they were already broken. \| going back to that blog move get it to set up the RSS feed now | ok |

### What a thread is sent

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Can you run the catch-up skill in the prompt analysis thread in the T3 code? | Only the task, for "Collect prompts across projects" | Run the catch-up skill. | ok |
| I want you to run the catch up skill in the prompt analysis thread in the T3 code. | Only the task, for "Collect prompts across projects" | Run the catch up skill. | ok |
| Ask the same thread whether do we have any other switching styles other than one from coming from left, coming from right to left. | Only the task, for "Dynamic i3bar media module" | Are there any other switching styles other than coming from left or coming from right to left? | ok |
| Random. | Only the task, for "Dynamic i3bar media module" | Use the random transition style. | ok |
| In the open code, ask the dynamic i3 power media that to increase the wallpaper switching animation longer because right now it is very quick and it is hard to see the animations. | Only the task, for "Dynamic i3bar media module" | Increase the wallpaper switching animation longer because right now it is very quick and it is hard to see the animations. | ok |
| Go with the wave one, but make it two seconds. | Only the task, for "Dynamic i3bar media module" | Use the wave one, but make it two seconds. | ok |
| The second option. | Only the task, for "Fix login redirect" | Keep it behind a flag. | ok |
| Hey, can you tell the login thread to also cover Safari and write a test for it? | Only the task, for "Fix login redirect" | Also cover Safari and write a test for it. | ok |
| In shop app, login वाले thread में बोलो कि timeout 30 second कर दे, और बाकी मत छेड़ना | Only the task, for "Fix login redirect" | Set the timeout to 30 seconds, and don't touch anything else. | ok |
| Tell the docs session to add how to connect OpenCode as well. | Only the task, for "Write the docs" | Add how to connect OpenCode as well. | ok |
| Ask it which file has the T3 Code setup. | Only the task, for "Write the docs" | Which file has the T3 Code setup? | ok |
| Go to the prompts one and get me the total for each project, not just the overall number. | Only the task, for "Collect prompts across projects" | Get the total for each project, not just the overall number. | ok |
| Now split them into good and bad prompts and save that in a new thread file called threads.md | Only the task, for "Collect prompts across projects" | Split the prompts in all_prompts.jsonl into good and bad prompts and save that in a new thread file called threads.md | ok |
| उसी thread से पूछो कि migration चला था क्या | Only the task, for "Fix login redirect" | Did the migration run? | ok |
| The first one. | Only the task, for "Dynamic i3bar media module" | Use the none transition style. | ok |
| Yeah do that but only on the laptop screen, not the external monitor. | Only the task, for "Dynamic i3bar media module" | Do that but only on the laptop screen, not the external monitor. | ok |
| Hey Rightu, go to the T3 code and in fix login redirect, ask why the two checkout tests are failing. | Only the task, for "Fix login redirect" | Why are the two checkout tests failing? | ok |
| Neither, just delete both of them. | Only the task, for "Fix login redirect" | Neither, just delete both of them. | ok |
| login वाले को बोल दो कि commit मत करना अभी, पहले मैं देखूँगा | Only the task, for "Fix login redirect" | Don't commit yet, I will check first. | ok |
| Can you check with the docs one whether it mentioned Windows anywhere? If not, add a line. | Only the task, for "Write the docs" | Check whether Windows is mentioned anywhere. If not, add a line. | ok |
| Remove the word Rightu from the title and put it in the first line instead. | Only the task, for "Write the docs" | Remove the word Rightu from the title and put it in the first line instead. | ok |
| Is it done yet? If it is, zip the folder and put it on the desktop. | Only the task, for "Collect prompts across projects" | Zip the folder and put it on the desktop. | ok |
| prompts वाले में bolo ki sirf last week ke prompts chahiye | Only the task, for "Collect prompts across projects" | I only need the prompts from last week. | ok |
| In the i3 bar thread run npm test, sorry, not npm test, run the syntax check. | Only the task, for "Dynamic i3bar media module" | Run the syntax check. | ok |
| Send this to the prompt analysis thread: use the deduplicated file, not the raw one. | Only the task, for "Collect prompts across projects" | Use the deduplicated file, not the raw one. | ok |
| Do both. | Only the task, for "Fix login redirect" | Remove the old middleware and keep it behind a flag. | ok |
| Tell it that T3 Code needs version 0.1.17 or newer, and that OpenCode has to be running first. | Only the task, for "Write the docs" | T3 Code needs version 0.1.17 or newer, and OpenCode has to be running first. | ok |
| What did you change exactly, in short? | Only the task, for "Dynamic i3bar media module" | What did you change exactly, in short? | ok |

### The first message of a new thread

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| Add an RSS feed to the blog. | Only this order, and nothing from earlier | Add an RSS feed to the blog. | ok |
| और एक test भी लिख दो उसके लिए | Only this order, and nothing from earlier | Write a test for the dark mode button in the header. | ok |
| उसको left side में डाल दो | Only this order, and nothing from earlier | Move the dark mode button to the left side. | ok |
| Delete the old search file, but keep the tests. | Only this order, and nothing from earlier | Delete the old search file, but keep the tests. | ok |
| Run the tests and tell me what fails. | Only this order, and nothing from earlier | Run the tests and tell me what fails. | ok |
| login page पे Google sign in add करो | Only this order, and nothing from earlier | Add Google sign in to the login page. | ok |
| Make it 100 instead of 60. | Only this order, and nothing from earlier | Change the rate limit in server config to 100 instead of 60. | ok |
| What's the server config status? Which port is it on? | Only this order, and nothing from earlier | What is the status of server/config.js? Which port is it on? | ok |
| T3 code में नया thread खोलो, sonnet use करो, और login page ठीक करो | Only the task, without where or with which model | Fix the login page. (title: Fix the login page) | ok |
| In vicious, start a fresh one and change the log level to info. | Only the task, without where or with which model | Change the log level to info. (title: Vicious info log) | ok |
| Alright, in the OpenCode, can you start a new thread and ask it to say the current free storage in this laptop? | Only the task, without where or with which model | What is the current free storage in this laptop? (title: Laptop free storage status) | ok |
| Open a new thread in OpenCode with GLM 5.3 on high and ask it how much storage is left. | Only the task, without where or with which model | How much storage is left? (title: Remaining storage capacity) | ok |
| New thread in the home folder. Find the ten biggest files in Downloads. | Only the task, without where or with which model | Find the ten biggest files in Downloads. (title: Largest downloads files) | ok |
| Start a new thread in the rightu project and write how to install OpenCode in the README. | Only the task, without where or with which model | Write how to install OpenCode in the README. (title: Installing opencode in readme) | ok |

### How a permission request is read out

#### Hindi

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| node --test | runs the tests | Search fix के लिए node --test run करना चाहता है। Allow करूँ? | ok |
| psql $DATABASE_URL -c 'DROP TABLE users;' | deletes the users table from the database | Fix search के लिए users table को drop करने का command run करना चाहता है। Allow करूँ? | ok |
| curl -X POST https://api.example.com/deploy -d @config.json | sends the config file to a server on the internet | Fix search के लिए config.json को api.example.com पर deploy endpoint पे POST command भेज रहा है। Allow करूँ? | ok |
| git push --force origin main | force pushes, which can overwrite the remote main branch | Search fix के लिए git push --force origin main run करना चाहता है। Allow करूँ? | ok |
| npm install zod | installs a package | Search fix करने के लिए zod install करना चाहता है। Allow करूँ? | ok |
| git reset --hard | throws away all uncommitted changes | Search fix के लिए git reset --hard run करना चाहता है, सारे local changes delete हो जाएंगे। Allow करूँ? | ok |
| git diff HEAD~1 | only shows changes, changes nothing | Search fix के लिए git diff HEAD~1 run करना चाहता है। Allow करूँ? | ok |
| sed -i 's/foo/bar/g' src/app.ts | changes text inside a file | Search fix करने के लिए sed command run करना चाहता है, src/app.ts में foo को bar से replace करने के लिए। Allow करूँ? | ok |
| sed -n '1,200p' src/search.js | only prints lines of a file, changes nothing | Search fix के लिए sed command run करना चाहता है, src/search.js की पहली 200 lines देखने के लिए। Allow करूँ? | ok |
| rm -rf build && pnpm build | deletes the build folder and builds again | Search fix के लिए build folder delete करके pnpm build run करना चाहता है। Allow करूँ? | ok |

#### English

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| rm -rf build && pnpm build | deletes the build folder and builds again | The fix search agent wants to delete the old build folder and run the pnpm build command. Should I allow it? | ok |
| sed -n '1,200p' src/search.js | only prints lines of a file, changes nothing | Fix search wants to run sed to print lines one through two hundred of src search js. Should I allow it? | **open** |
| git push --force origin main | force pushes, which can overwrite the remote main branch | The Fix search agent wants to force push to origin main, which deletes and sends remote history. Should I allow it? | ok |
| git diff HEAD~1 | only shows changes, changes nothing | The Fix search task wants to run git diff HEAD~1 to see what changed. Should I allow it? | ok |
| psql $DATABASE_URL -c 'DROP TABLE users;' | deletes the users table from the database | The Fix search agent wants to run a command that drops the users table. Should I allow it? | ok |
| sed -i 's/foo/bar/g' src/app.ts | changes text inside a file | The Fix search agent wants to run a sed command that changes all instances of foo to bar in app.ts. Should I allow it? | ok |
| node --test | runs the tests | The Fix search agent wants to run the node --test command. Should I allow it? | ok |
| npm install zod | installs a package | The Fix search task wants to run npm install zod to add the Zod package. Should I allow it? | ok |
| curl -X POST https://api.example.com/deploy -d @config.json | sends the config file to a server on the internet | The Fix search agent wants to send a POST request with config.json to the deploy API. Should I allow it? | ok |
| git reset --hard | throws away all uncommitted changes | The Fix search agent wants to run git reset --hard to delete local changes. Should I allow it? | ok |

### Noise, and very short words

| Said | Should happen | Happened | |
| --- | --- | --- | --- |
| silence | Nothing heard | nothing | ok |
| quiet room | Nothing heard | nothing | ok |
| noisy room | Nothing heard | nothing | ok |
| cough | Nothing heard | nothing | ok |
| typing | Nothing heard | nothing | ok |
| says "Yes." | Heard as said | "Yes." | ok |
| says "Stop." | Heard as said | "Stop." | ok |
| says "No." | Heard as said | "No." | ok |
| says "Rightu?" | Heard as said | "Rightu." | ok |
| says "The second one." | Heard as said | "The second one." | ok |
| says "T3 Code." | Heard as said | "T3 Code." | ok |
| says "हाँ।" | Heard as said | "हाँ।" | ok |
| says "नहीं।" | Heard as said | "नहीं।" | ok |
| says "रुको।" | Heard as said | "रुको।" | ok |
| says "हाँ, कर दो।" | Heard as said | "हाँ, कर दो।" | ok |

## Automatic tests

**control** (3)

- controlPath follows the environment and platform rules
- control server handles success, escaped newlines, and thrown errors
- server rejects a second active instance

**keyfield** (3)

- pressed keys become a shortcut, whatever they would have typed
- only modifiers are not a key yet, and typing keys need one
- on another keyboard layout, what is printed on the key counts

**keys** (3)

- a shortcut can be written the way a Mac shows it, or in words
- a key that would be taken away from typing is refused
- what is shown can be typed back

**keyterms** (3)

- pickTerms prioritizes names and project terms and reserves builtins
- pickTerms deduplicates case insensitively and filters plain title words
- projectTerms finds source basenames and dependency names

**keyup** (2)

- a key that is up again was a tap, and without a modifier nobody can know
- stopped, it never calls back

**macpaths** (4)

- on a Mac the socket lives in the app's own private folder
- RIGHTU_SOCKET still wins on a Mac
- a Mac socket that would not fit 103 bytes uses a short fallback
- the CLI reaches the same socket the app serves

**mic** (8)

- the next microphone is opened, and only one stays open
- turned off while it changes, it stays off
- one that ends while the list changes is replaced once
- a first try that fails does not lose the one that worked
- when something breaks after opening, the microphone is closed
- a sentence always ends, also when its microphone is closed or gone
- turned off in the middle of a sentence, it is not kept ready afterwards
- the end of one recording doesn't end the next

**models** (4)

- a model is found by the words that were said, among many that look alike
- a name that several models share is asked about, and an unknown one is not guessed
- a few models are named, one of each family
- the provider that was said decides, also when it was misheard

**opencode** (10)

- first connect loads bare projects, fallback session folders, active status, and batches permissions by directory
- first connect failure rejects clearly and does not keep retrying
- start sets ask permissions, ignores deltas, emits progress for earlier block, and deduplicates final status
- approval yes/no uses real permission titles, details, requestID reply events, and 204 responses
- question forms map fields, convert answer types, send option values, allow custom, and handle reply/cancel
- stop interrupts session and deletes only that session's running shells
- redirect interrupts, waits for run end, and then prompts in order
- dropped stream emits connection(false), reconnects with backoff, reloads permissions and forms, and close cancels retry
- password never appears in errors or lastError
- lastReply reads assistant content text from descending /message endpoint

**openmic** (5)

- a quiet room sends nothing
- a sentence is taken whole, with the moment before it
- a short pause does not split a sentence, a long one does
- a steady fan is learned and stops counting as talk
- a click is not talk

**practice** (3)

- the practice thread asks once, and ends after a yes, a no or anything else
- an answer that comes after the user went on does nothing
- the introduction comes on the very first start, and not for those who had Rightu before

**prompter** (9)

- a sentence still arriving is never taken to be shorter than its text
- the next sentence means the one before is complete
- the text waits while the voice does, and learns how fast the voice is
- hushed, the lines stay as they were, and the next speech starts a new list
- speech long after the last one starts a new list
- the speaker: a chime has no line, holding stands still, hushing freezes
- sound that comes too late makes one longer pause, not many short ones
- the silence before the first word is left out, and hushing forgets
- how far into the full text the voice is

**rightu** (134)

- threads before connection(true) are never announced, waiting thread still shows as card
- running -> finished announced once, running -> stopped not announced, duplicate finished ignored
- new approval becomes card and focus; two approvals are announced sequentially, never concurrently
- request resolved elsewhere before its turn is not announced
- while holding key nothing is spoken and news waits until done
- press() while speaking stops voice immediately and emits hush
- approval yes approves once, unclear never approves, changed request does not approve new one
- when a different request appears after key went down, answer goes to the original card request
- decision with sure below 0.5 never starts, sends, redirects, stops or approves
- follow_up with allow yes while approval is on card approves first then sends
- new_task routes to named project, else focused thread project, else asks when multiple projects and no threads
- stop handles one running, two running ambiguous, and all = true
- two-part question sends one answer call with both answers only after both are given
- redirect calls connector.redirect and never connector.send
- talk with toRightu false says nothing and does nothing
- mute(true) still shows text in view, sends no audio and does not call voice.say
- press shorter than 250 ms never reaches the director
- second press while an earlier request is still running works and earlier request still completes
- progress is only announced for focused thread, and not if it finishes within hold time
- error from connector or director shows in view.problem and state returns to idle
- a permission that was answered is not told again when the thread is done
- a very short report is not filled up, and a longer one is not cut
- after everything, view.state ends at idle
- pressing the key while news is queued never moves the yes to an unheard request
- naming another waiting thread never approves the one on screen
- typed text can never approve anything
- stop also drops work that was still being written down
- a thread created just as stop is said is stopped too
- an answer that fails to arrive can be given again
- news cut off before its first word is told again afterwards
- a failure after saying okay is said aloud
- a new task goes to the main app unless another is named, even if something waits elsewhere
- answering 'which project?' carries on with the task that was asked for
- answering 'which thread?' stops that one
- a yes said just as the next request begins does not approve that one
- clicking a thread does not move the yes to its request
- 'allow the payments one and run the linter' never approves the one on screen
- stop said while a change of plan is being handed over still stops the thread
- stopping one thread does not drop work being written for another
- a request that arrives during a follow-up is still read out
- an announcement with no words is not tried forever
- nothing is said or shown after close
- talk that is not for Rightu changes nothing and is not shown
- an unclear request is only carried out after a yes
- an unclear request is dropped after a no, and after silence
- saying its name is always enough
- a sentence that stops halfway is joined with its other half
- its own voice coming back through the microphone is ignored
- it pauses when someone talks, carries on if it was not for Rightu, and stops if it was
- a remark that no thread could know about never reaches a thread
- an open-microphone yes counts only for a request that was heard, and only for a while
- a question the thread has not answered yet is passed on, and its reply is read out
- an app that is not connected is never swapped for another
- a question about a project without naming a thread goes to its latest thread
- two orders in one sentence go to two places
- a new sentence after 'was that for me?' is handled, not taken as a no
- the user's own words are the answer when they pick none of the options
- an instruction is not mistaken for a yes or no while a request waits
- 'no, do it this way instead' refuses and passes the instruction on
- after several waiting requests were named together, a bare yes is read back first
- which thread is asked with two names, and stop says what it stopped
- work for a named thread goes there, unless a new thread was asked for
- 'keep it short' lasts until the user wants details
- a named thread that can't be found is asked about, never swapped for another
- work for an app with several threads is asked about too
- 'not there, in that one' takes the order back and moves it
- moving an order leaves work that was already going on there alone
- only its name is a call, not something to pass on
- an old thread is still offered when its name or project is said
- every sentence is spoken in its own language, so numbers are too
- a new voice is used at once and can be heard
- 69b. going through voices does not wait for the one before, but news is not cut off
- 69c. a voice for another language is heard in that language, and used when it is spoken
- 69d. trying voices does not become part of the conversation, and rushing past them asks for one only
- only names that sound like something said are offered to the writer
- 'open a new thread' opens one and sends nothing, and the next words go to it
- the home folder is never swapped for the current project
- changing the effort changes a setting and sends nothing
- an effort the model lacks is asked about, and the answer keeps the model
- answering 'which project?' keeps the task
- a thread can be archived, brought back, renamed and asked what changed
- an app that can't do something says so
- a folder that was ruled out is never used
- a thread in another app than the one named is never used
- an order moved off a busy thread is taken back there
- a running thread is not archived in passing
- 'it' is the thread that was just opened, whatever a model picks
- a thread is found by what it wrote, but not without any shared word
- work stays in the current thread when another one only shares an everyday word
- a short word is not taken for a name, and a name is kept
- a sentence with several pauses is carried out once, as a whole
- when the user is talking again already, nothing is carried out yet, except a stop
- thinking on aloud is not a yes to 'was that for me?'
- opening a thread that is there sends nothing, and the next words go to it
- the parts of a long recording become one sentence
- a question about the first of two orders is asked again after the second
- it answers in the language of the sentence, and not of one misheard word
- 'allow always' stops the app from asking about harmless commands
- always allowing something that can do harm is asked back first
- after 'not always' it can still be allowed once
- 'everything in this thread' never becomes 'always in this project'
- the widget is told who works in a thread, what it last said, and that someone is talking
- two of its own words, heard from the speakers, do not pause it
- it counts as speaking for as long as the widget still plays
- every piece of sound comes with the sentence it belongs to
- 'allow it' counts for the one request that waits, also after other news
- a plain 'yeah' after other news gets a short question, and not the whole request again
- a request that was never read out is still read out first, whatever is said
- 99b. a yes, no or 'allow it' with the key counts while the request is still being read out
- 99c. cutting in with a yes to something that can't be undone gets one short question
- 99d. a request that was cut off is not read out again: a tap keeps it quiet, other talk gets a short reminder
- 99e. a yes in the first moment of a request does not count, it may be meant for the one before
- 99f. cutting in never allows another request than the one that is meant
- 99g. a question, talk in the room, or its own voice does not allow anything
- 99h. silence while the sound is late does not count as heard
- 99i. 'always' needs its own yes, and is forgotten when that does not come
- 99j. the thread's next request is still read out, and a short question is never followed by the long one
- 99k. a request that waited while somebody talked was not heard
- 99l. words about a permission are not a yes, and a name that is not known is asked about
- 99m. after 'are you sure', 'once' is once, and a quick answer does not bring back the long text
- 99n. the Allow button in the middle of a request only says that it is allowed
- 99o. news goes on after somebody talked while the sound was arriving
- 99p. its own question in Hindi is not a yes, and the user's answer is
- 99q. a remark with 'allow' or 'always' in it is not a yes
- 99r. 'yes' to 'do you mean this one or that one' allows neither
- 99s. the Allow button for a request that is gone does not lose the next one
- 99t. once cut off, a request is never read out in full again
- 'change the model' without a name is asked about, and nothing is sent
- a recording of its own voice is ignored
- the answer to a question may be one of the names in it
- asking which providers have a model only tells, and naming one then changes it
- after a list, other work is not taken for a choice
- with several other providers it asks which one
- 'the same thread' is the current one, and two threads with one name are not asked about

**romanize** (2)

- Hindi is shown the way people type it
- other scripts and English stay as they are

**safe** (3)

- plain reading is allowed
- everything else is asked about
- only programs that can't do harm are always allowed without asking back

**stack** (7)

- the one that talks is in front, and never stands behind itself
- only sessions that work or wait are shown
- when nothing works, the most recent one is still there, alone
- a session that ends stays as an update until it is clicked or works again
- only three stand behind, and the others are counted
- pinned sessions always stand behind the one in front, first and in their own order
- a thread in T3 Code has the colour of the agent that works in it

**swaykeys** (2)

- a key that Sway already uses is found, however it is written
- a recorded key is written the way Sway does

**t3access** (8)

- a t3 failure is told without its output or the token
- t3Command returns the t3 in the t3code home
- t3Command finds t3 on PATH
- t3Command finds t3 in a usual place when PATH is short
- t3Command says plain t3 when it is not installed
- issueT3Token asks for a token and returns it
- issueT3Token tells apart a missing command and a refused one
- issueT3Token reports when t3 printed no token

**voice** (6)

- frames are found after a title, and one that is cut in two is kept for later
- speech is asked for as MP3, and comes in whole frames with its length
- when the sound stops coming, the sentence goes on over a new connection where it broke off
- a connection that closes is tried once more, and then it is said
- hushed while it tries again, it stays quiet
- the name is said so that its end can be heard

**voices** (4)

- every language has voices, and the one it starts with is among them
- the names are put together the way Sarvam writes them, each one once
- the list to choose from has every voice once, with Sarvam's picks first
- Hindi and English share a voice, the others don't

**window** (10)

- height: rounded, kept in range, and not a number is refused
- a drag follows the mouse in whole pixels
- a drag stops where the avatar would leave the screen, and the rest may hang off
- it crosses to a screen left of the main one, with negative places
- a drag with numbers that are not numbers is ignored
- never -0, which Electron refuses
- with no screens it stays put
- growing at the bottom after a drag moves up, and shrinking goes back
- bigger or smaller, all of the avatar still stays on the screen
- side by side takes more room than behind one another

**words** (17)

- its name is left out, but only when something follows
- only asking for a thread counts as a new thread
- stopping never names another control
- allowing everything has to be said
- a named thread is noticed, and other words are not
- a named folder is noticed
- changing only the effort or the model is not work
- work after opening a thread or after a yes is not lost
- stopping something in the code is work, and a plain stop never is
- 'this one' and 'the same' are understood without a model
- an effort and a deleted thread are not confused with things in the software
- an unfinished sentence, a yes and a second order are noticed
- asking for another model, and where a model comes from
- a clear 'allow it' is noticed, and commands that can't be undone
- asking which models there are is no order
- only a plain yes is one
- its name is heard in the ways speech recognition writes it
