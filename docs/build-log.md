# Build log

What was done, in order. Times are IST, taken from the session records. The newest entries are at the end.

Tests against T3 Code and OpenCode ran on separate copies with their own data and ports, unless an entry says otherwise.

## 25 December 2026: research and connection tests

| Time | What was done | Result |
| --- | --- | --- |
| 12:05 | Read the first idea and looked at Sarvam's, T3 Code's and OpenCode's docs | First architecture and drawing |
| 12:43 | Looked for similar tools and T3 Code's own voice plans | No two-way voice for coding agents in Indian languages found |
| 12:55 | Collected Sarvam's published speeds | Estimated about 1 second to the first word |
| 13:12 | Tested controlling T3 Code 0.1.17 from outside | Start, follow, approve, deny, cancel and follow up worked |
| 13:11 | Tested OpenCode 2.6.6 the same way | All worked. Shell commands run without asking unless told to ask |
| 13:32 | Updated the drawing and the research summary | |
| 22:19 | Read the kickoff transcript | Checkpoints, points and rules added to the summary |
| 23:33 | Chose the name Rightu and made the repo | |
| 23:44 | **Commit `4e763e7`**: README, sketch and connection tests | Pushed at 23:45 |

## 26 December 2026: sketches and first Sarvam calls

| Time | What was done | Result |
| --- | --- | --- |
| 00:26 | Redrew the main screen in the simple style | |
| 00:52 | Ran real tasks in both apps for a sketch with their real screens | `sketch-real.png` |
| 02:05 | First Sarvam calls: Saaras, Prism, 105B and Bulbul in one spoken turn | About 0.64 s from the end of speech to the first sound |
| 02:05 | Compared automatic language detection with Hindi | Auto heard "one और two" as "1 OR 2". Hindi was set as the default |
| 02:27 | Read Sarvam's guides for realtime speech, voices and voice agents | |
| 02:28 | Tested code words, meaning and approvals | 7 of 9 code words with a word list, 14 of 14 meanings, 10 of 10 approvals |

## 26 December 2026: the app

| Time | What was done | Result |
| --- | --- | --- |
| 03:28 | Set up the project with Electron and TypeScript | |
| 03:29 | Wrote the shared types that every part uses | |
| 03:30 | Gave the OpenCode connector to Gemini Helium | Draft at 03:33 |
| 03:31 | Wrote the T3 Code connector | |
| 03:32 | Tested it live with four threads at once | Deny, question, change of plan and stop passed. Two small faults fixed, approval passed at 03:33 |
| 03:33 | Wrote the Sarvam parts: listening, speaking, writing and deciding | |
| 03:35 | Gave key terms and the `rightu` command to GPT-6 Luna | Done at 03:38, one fault with split Hindi letters fixed |
| 03:35 | Wrote the director, which works out what was meant and words the replies | 22 of 25 test sentences right, then 25 of 25 after fixes |
| 03:37 | Wrote the controller, which acts on it and tells the news | |
| 03:38 | Gave the controller's behaviour tests to Gemini Helium | 21 tests |
| 03:39 | Wrote the window, widget, sound, settings and saved keys | |
| 03:41 | First run, on a hidden screen with a recorded voice and no sound | Worked. Position and size fixed |
| 03:42 | Rightu named states that were not true when asked for status | Counts are now made in code. 20 of 20 answers right |
| 03:42 | First full spoken task in T3 Code | Task, question, answer and approval worked |
| 03:44 | Listened back to the voice and tested cutting in | Clear, and silent at once |
| 03:45 | Measured the word list | 12 words work better than 50. 105B corrects the rest |
| 03:46 | Recorded real OpenCode events and sent them to Helium | Connector corrected by 03:53 |
| 03:47 | **Commit `9143114`**: the app with T3 Code | |
| 03:47 | First review by Claude Opus | 18 findings, among them a "yes" that could reach the wrong request |
| 03:49 | Tested the hold key, first run, a wrong key and connecting T3 Code | A refused key could not be replaced. Fixed |
| 03:53 | Fixed the review's findings and added tests | 45 tests |
| 03:54 | Tested OpenCode live with the same checks as T3 Code | Both pass |
| 03:54 | **Commit `77fbf74`**: OpenCode and safer approvals | |
| 03:55 | Ran both apps from one widget | New tasks now go to the main app unless another is named |
| 03:56 | Built packages for Linux, Mac and Windows | They build. Only Linux was run |
| 04:01 | Added follow-ups to "which project?" and "which thread?" | |
| 04:04 | Set rules for commands OpenCode may run without asking | |
| 04:08 | Full session across both apps, spoken | Worked. Picture taken for the README |
| 04:10 | **Commit `0ea8a30`**: packages, README and everyday fixes | |
| 04:11 | Tested a long pause and T3 Code restarting on another port | Both fine |
| 04:11 | Second review by Claude Opus | 13 findings, among them ways around the command rules |
| 04:15 | Added Tamil, Telugu, Kannada, Bengali and Marathi | 30 of 30 test sentences understood |
| 04:17 | Replaced the command rules with a short list of allowed commands, and fixed the other findings | 58 tests |
| 04:20 | Measured how requests are described before a yes | 35 of 40 right. Prism now checks the command first, and one was wrong out of about 50 |
| 04:23 | **Commit `c7135ef`**: languages and safer requests | |
| 04:23 | Approved a real command by voice, and tried the same by typing | The spoken yes worked, the typed one did nothing |
| 04:25 | **Commit `3e7ac80`**: never take over a key Sway already uses | 59 tests |

## 26 December 2026: first use by a person

Tried with a real microphone and the T3 Code used for daily work.

| Time | What happened |
| --- | --- |
| 04:44 | Connected to T3 Code and answered |
| about 05:00 | Asked for the last update of an OpenCode session. Rightu started a new T3 Code thread, and that agent asked OpenCode |
| about 05:00 | Results were read out without some of the important parts |
| about 05:00 | Asked about the server config status in a project. Rightu said it didn't know instead of reading or asking the thread |
| about 05:00 | English speech showed up in Hindi letters first and changed to English after |
| about 05:00 | Holding a key gets in the way. It should listen all the time |
| about 05:00 | The look is still the sketch. It should be minimal and modern |

## 26 December 2026: after the first use

| Time | What was done | Result |
| --- | --- | --- |
| 05:05 | Wrote this log from the session records | |
| 05:06 | Compared ways of listening on English and Hinglish | Hindi mode got 11 of 12 right but showed English in Hindi letters while talking. Automatic mode showed it right but got 8 of 12. Rightu now uses both at once, and the language setting is gone |
| 05:07 | Looked at how OpenCode's background service can be found | One click connects it |
| 05:09 | Both connectors can read a thread's messages. Subagents are hidden | |
| 05:10 | Questions are answered from the thread's own conversation, or passed on to the thread | |
| 05:13 | Wrote the open microphone, the pause while others talk, the settings and the local log | |
| 05:15 | Set up test copies with projects like the ones used in real life | |
| 05:17 | Replayed the first user's requests | OpenCode only, correct server config, open points included |
| 05:18 | Earlier questions were mixed into a new one | Fixed. Only new words are passed on |
| 05:19 | Helium, Luna and DeepSeek wrote 151 things an open microphone might hear | Asking "who is this for?" tells them apart 93% of the time |
| 05:23 | Unclear requests that would change something are now checked with "Was that for me?" | |
| 05:24 | Ran the app hands-free on one long recording | Worked. A question for a colleague reached a thread, and a video cut Rightu off. Both fixed |
| 05:29 | Nine simulated developers, played by the three small models, talked to Rightu | Average score 3.9 of 10. "Say it again" 10 times in 61 sentences |
| 05:29 | Claude Opus tried it on the test copies for 12 conversations | 11 findings, among them two orders in one sentence and a lost answer |
| 05:31 | Drew four looks for the widget | `design/ui-styles.html` |
| 05:35 | Fixed the findings from both | 85 tests |
| 05:36 | The same nine developers again | No "say it again", no silence and no "I don't know" in 56 sentences. The average score did not rise: 3.4 of 10. Many complaints left are about the made-up agents leaving work half done |
| 05:37 | **Commit `fcfdc62`**: hands-free and answers from the threads. One test was failing in it | Fixed in `45a734e` |
| 05:40 | Reran all live checks | 20 of 20 requests described correctly |
| 05:42 | Traced two bad talks from the second round | Rightu had made up two project names while splitting a sentence, and sent work to the wrong project. Splitting now only cuts the user's own words |
| 05:43 | Two of the simulated developers tried again | One went from 3 to 8 of 10, with every order in the right place. The other got 4, because it ignored "keep it short" |
| 05:45 | "Keep it short" is now followed until details are asked for | 87 tests |
| 08:57 | The new version was started for a second try by a person | Orders for two named threads went to other threads |
| 09:04 | Traced it in Rightu's log | Only the 40 latest threads were considered. When the named one was not among them, the last thread in that app was used |
| 09:04 | Found that DeepSeek, playing test users, had left 46 archived threads in the real OpenCode | Rightu listed archived threads, so they took up the list. It no longer does, and test users no longer use OpenCode |
| 09:09 | Threads are found by name and project, however old. If the named one is not found, Rightu asks | 14 of 14, with the sentences from that try |
| 09:09 | "Not there, do it in the prompts thread" takes the order back and moves it | |
| 09:09 | Played silence, noise, a cough and typing to it | It heard "Rightu" each time. It now hears nothing, and still hears "yes" and "stop". 93 tests |
| 09:23 | Third try by a person | The right threads were found, but they were told "run the catch-up skill in the prompt analysis thread in T3 Code". "Random" became "Generate a random output" |
| 09:29 | Traced both | The writer passed on where the order was going, and never saw what the thread had just offered |
| 09:35 | Compared models on 14 to 28 spoken requests | 105B Conversations 20 of 28, DeepSeek V4.1 Flash 27, Gemma 4 28. GLM 5.3 Flash was not measured, because it can't answer without thinking first |
| 09:36 | Gemma 4 now writes the instructions, with DeepSeek as the backup when it is slow. 105B still does the talking | 28 of 28 in the last four runs, about 0.26 s |
| 09:36 | Numbers in English sentences were read in Hindi | The voice was always set to Hindi. Each sentence now has its own language |
| 09:36 | Six voices to choose from in the settings | Tried in a separate copy of the app. 96 tests |
| 09:38 | Fourth try by a person | A new OpenCode thread failed with "Variant unavailable". "Change the variant to high" was sent to the agent as work. "Open a new thread in the home folder" was sent to another project as work |
| 09:47 | Traced all three | OpenCode's default agent asks for "xhigh", which its model does not have. Models, efforts and empty threads could not be controlled at all |
| 09:54 | A page to record test sentences with one's own voice | `npm run record`, 25 scenarios. The recordings stay on the computer |
| 09:57 | Separate copies of both apps, with the same wrong default | The error was reproduced |
| 09:58 | Claude Opus listed everything both apps can do, and read the new code | 15 faults found and fixed. The list is in `docs/controls.md` |
| 10:07 | Model, effort, empty threads, home folder, plan mode, archive, rename, compact, taking back a message and changed files work by voice | 31 of 31 sentences understood. All steps pass on both copies. 103 tests |
| 10:13 | Claude Opus checked everything again, against the list of requests | Not ready. 16 findings. The worst: "stop" could archive a thread, and a plain yes could allow a whole thread |
| 10:22 | All 16 worked on. Stop, archive, allowing everything and naming a thread now also need the right words | One of the user's own sentences broke on the way. It is a fixed test now |
| 10:27 | The same reviewer checked again | 16 fixed or nearly fixed. 4 new mistakes that had to be fixed first, among them "kill the old server" stopping the agent. 9 smaller ones |
| 10:31 | Those 13 worked on as well | 76 risky sentences, 119 tests, all steps on both copies |
| 10:37 | A page with every tested sentence, what should happen and what happened | `docs/tested.md`. The reviewer's conversations became a permanent check |
| 10:51 | Read all results, also those that were counted as right | 5 more faults found and fixed. "Haan" was heard as "T3 Code", and "delete everything in the build folder" went to another project |
| 16:11 | Played 22 recordings of a real voice to Rightu, in English and Tamil mixed with English | 17 understood right away |
| 16:20 | Found that long recordings lost their end | Sarvam sends the words in parts, about every 18 seconds. Only the first part was used, and the rest could end up in the next sentence. Now all parts are put together |
| 16:36 | People stop to think. Half an order is not carried out any more | All 22 recordings do the right thing with the open microphone, and 13 of 13 with the key held. 130 tests |
| 16:37 | Pushed to GitHub | Types, tests and packages passed on Linux, Mac and Windows |
| 22:20 | Fifth try by a person | Works well. OpenCode offers "allow always", but Rightu said that it can't |
| 22:29 | "Allow always" by voice and as a button | Tried with a real OpenCode. It says what will be allowed, and asks back first if that can do harm |
| 22:29 | Somebody could not add the key on a Mac | A Paste button, the Mac's own paste keys, and a message when a key is wrong. The build now tries this on a Mac and on Windows |
| 22:29 | A key that turns the microphone on and off | 135 tests |
| 22:49 | Sixth try by a person | "Change the model to DeepSeek V4.1 Flash" was not found, and a permission was read out again and again |
| 23:01 | Models are chosen by the words that were said | There are eight kinds of DeepSeek Flash, and a model could not decide between them. Tested on a real list of 212 models |
| 23:01 | Switched a failed Claude thread to another provider in a copy of T3 Code | The next message was answered |
| 23:01 | "Allow it" counts for the one request that waits, also after other news | Not for commands that can't be undone. 146 tests |
| 23:08 | Seventh try by a person | "Use Gemini Helium in Antigravity" started with the model used before. "From OpenCode Go" and "change the provider" were not followed |
| 23:20 | The provider that was said decides where a model comes from | The five sentences of that try were tested on the real list of models, and all found the right one. 178 simulated talks, 147 tests |

## 28 December 2026: one version

| Time | What | Result |
| --- | --- | --- |
| 13:03 | Eighth try by a person, with the new look | "Change that thread to the OpenCode Go provider" and "in the same thread" were not understood. The new look didn't have the model fixes of 26 December yet |
| 17:36 | The new look and the model fixes are one version now | All tests of both pass together |
| 17:45 | Listing models and providers, changing only the provider, "the same thread", and two threads with one name | The sentences of that try work with Sarvam's real models and pretend apps. 185 simulated talks, 204 tests |
| 18:55 | The build of this version | Passed on Linux and Mac. On Windows one test failed, because it made a file called t3 where the app looks for t3.exe. The test is corrected, the app is unchanged |

## 29 December 2026: voices

| Time | What | Result |
| --- | --- | --- |
| 00:15 | A person found that none of the six voices sounds good | Sarvam has 261 voices for this model, and 238 of them speak a language that Rightu speaks |
| 00:23 | Every one of the 238 said a line and was listened to again, those for Hindi and English in both | All work. 409 of 429 lines came back word for word, and the other 20 with one word written differently. Usually the first sound comes after 0.17 seconds |
| 00:23 | All of them can be chosen in the settings, for each language | Tried with the mouse in the real app. A second check found that Rightu remembered the samples as part of the conversation, which is corrected. 211 tests |
| 00:50 | A person cut in on a permission with "allow it", and it was read out again | With the talk key, Rightu forgot what it had just been reading. Now the answer counts after 1.2 seconds of reading. Things that can't be undone get one short question |
| 01:24 | Claude Opus tried three times to get something allowed by mistake | 23 findings, new and old ones. Among them: with two requests waiting, a yes could reach the wrong one, and "What permission is this?" counted as a yes. Corrected, except that a tap in the first moment still starts the request again |
| 01:24 | The permission talks again, with Sarvam's real models and pretend apps | 30 of 30 right. 231 tests. Not tried by a person yet |
| 01:51 | The build of this version | Passed on Linux and Windows. On a Mac with a small screen the settings ended 7 pixels below it. Now they scroll. Tried here with a pretend small screen, and not on a Mac yet |
| 02:39 | A second, smaller look with dots, in the colour of each agent | Every state was looked at once in the app, without a screen. No full test run yet, and not tried by a person |

Simulated users type their words, so this does not test hearing. The agents they talk about are played by a model and are less reliable than real ones.
| 06:50 | The Tamil examples in the README, with Sarvam's real models | Ten new sentences, all right. "Dark mode என்ன ஆச்சு?" is taken as a question for the thread and not as a question about its status, so the README has "எப்படி போகுது?" |
| 06:55 | In the practice, "it wants to run npm test" came back after the thread was done | A request that was read out was kept as something the user had heard. Before: 6 of 6 reports repeated it. After: none of 6. Very short reports are also no longer filled up |
| 06:58 | A first start in four steps, with one permission to practice with | Every step was used in the real app, off-screen, with both looks. With the real models, a spoken "Yes, allow it" ended the practice with the microphone always on and with holding |
| 07:10 | Claude Opus read the first start | 10 findings, all corrected. The worst: on the last step, an order went to the pretend agent and Rightu said it was done. Now the real apps are back by then. After that, four of four spoken runs went well. 236 tests. Not tried by a person yet |
| 07:48 | The build of this version | Passed on Linux and Windows. On the Mac, connecting T3 Code waited for the keychain, which asks the user first. Reproduced here with a keychain that never answers, and corrected: the access is used at once, like the Sarvam key |
| 08:41 | Packages that can be downloaded | The packaged Linux app and the AppImage were started here with an empty folder: the introduction is there, Sarvam refuses a wrong key, and the command that comes with it works. The build now does the same on all three systems, and signs the Mac app without a certificate. Not run there yet |
| 14:00 | The new sessions, sizes and keys from the other branch were read and tried, and the name got its sound | They fit on the version before without a conflict. Used in the real app on Linux, off-screen: sessions, bubbles and the first start work. One settings check failed once in four runs, while four copies ran at once. The voice now says "Rightuhh", which a person chose by listening. 250 tests, 2 of them only on a Mac. The build has not run yet |
| 15:22 | The build of this version | Passed on Linux and Windows. On the Mac a check stopped: it read the first menu in the settings, which is Look now, and expected Listen. The check is corrected, the app is unchanged. The talk key steps after it were run here on Linux, with the app told it is on a Mac, and pass |
