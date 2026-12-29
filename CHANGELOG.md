# Changelog

## 29 December 2026

### Downloads

- Packages for Mac (Apple silicon and Intel), Windows and Linux. Each one is started once in the build, except the one for Intel.

### The first start

- Four short steps: the Sarvam key, your apps, when Rightu listens, and one permission to practice with. The agent in the practice is pretend, and nothing on the computer is touched.
- The microphone stays off until you have chosen when Rightu listens. A Mac asks about it only then.
- "Introduction" in the settings shows it again. Whoever used Rightu before doesn't see it.
- With only OpenCode connected, Rightu no longer says that T3 Code was not found.

### A small look

- "Look" in the settings changes between the bubbles and dots. Dots is one small bar that opens for the words and moves with the voice.
- The dots have the colour of the agent in front: Claude orange, Gemini blue, OpenCode white, other agents in T3 Code pink. They are green when no thread is in front.
- The other threads are small marks beside them: a ring works, a full dot is done, a dot with a ring waits for you, and a dash failed or was stopped.

### Its name

- Rightu says its name as "Rightuhh", because some voices dropped the end of it. It is still written Rightu. More spellings of the name are understood too.

### What it says when a thread is done

- A permission you already answered is not mentioned again. "It wants to run npm test" used to come back when the thread was done.
- After a very short report, Rightu no longer adds things like "It is live" that the agent never said.

### Voices

- All voices of Bulbul v4 Flash in the languages Rightu speaks: 191 for Hindi and English, 10 for Tamil, 14 for Telugu, 11 for Kannada, 3 for Bengali and 9 for Marathi. There were six.
- Each language keeps its own voice. Hindi and English share one.
- Two buttons in the settings go through the voices one by one. The one you stop at says a sentence in the language it was made for.
- `test/live/voices.ts` lets every voice speak, listens back and saves the sound.

### Small screens

- The settings are never higher than the screen. On a small one they scroll.

### Permissions

- "Yes", "no" and "allow it" count once a request has been read out for a bit more than a second, also with the talk key. Until now the key made Rightu read it out again from the start.
- For something that can't be undone, cutting in gets one short question.
- From then on, a tap on the key stops the reading, and the request stays on the screen. After talk about something else there is a short reminder.
- A question such as "What permission is this?" or a remark such as "It always asks this" no longer counts as a yes. With two requests waiting and a name that is not known, Rightu asks which one is meant. "Just this once" after "Are you sure?" allows it once. With the open microphone, neither does "Should I allow it?" in its own voice. A "yeah, sure" that may be for somebody else is asked about first.

## 28 December 2026

### Sessions and pinning

- Only sessions that are working or waiting for you are on screen. One that ends stays until you click it. When nothing is running, the most recent one is there.
- The bubbles, the words and the buttons are smaller.
- Sessions can be pinned, up to three. A pinned one always stays on screen, also after a restart.
- The sessions there is no room for are all in a list that stays open while the mouse goes to it. A click brings one to the front, and a click on the number keeps the list open.
- The top bubble is no longer cut off while the mouse is on it.

### Models and providers

- "Which DeepSeek providers are there in T3 Code?" is answered, and changes nothing. "Use the Hyper one" after that picks it.
- "Change the provider" goes to the other provider that has the same model. With several, Rightu asks which one.
- When a model comes from several providers, Rightu says which one it uses.
- "In the same thread" is the current thread.
- With two threads of the same name, Rightu takes the current one, or else the latest. It used to ask "Which thread?" again and again.

## 27 December 2026

### New look

- The panel is gone. Every session is a bubble with a face, coloured by where it is from, and the one that talks comes to the front.
- Words move along as they are spoken, and open up when you point at them. When you and Rightu talk at once, Rightu is on the left and you are on the right.
- Pointing at a session behind shows what it did last and how it is doing.
- Questions and permissions are bubbles with their answers.
- While it hears you, the bubble turns to the right, shuts one eye, and thin sound waves run to its ear.
- Thinking, working, failed and needing you each look different, also for the sessions behind. The movements are small and calm.
- **Size** in the settings makes everything smaller or bigger. **Sessions** puts the bubbles side by side.
- Bubbles can be dragged. On Mac and Windows, clicks beside them go to the app behind.

### Rightu's voice on a poor connection

- Speech comes as MP3, which needs a sixth of what it did.
- It starts 0.2 seconds later, so that sound can come late without a gap. After a gap it waits longer: one pause, not many.
- The moving text keeps to the voice: it doesn't run ahead when the next sentence is already here, waits in pauses, and learns how fast the voice speaks.
- When Sarvam's voice stops in a sentence, Rightu connects again and goes on where it broke off. Until now it gave up with "stopped responding".
- Two of its own words, heard from the speakers, no longer pause it.
- The log says when sound came too late, when the voice was paused, and which problems were shown.

### On a Mac

- An icon in the menu bar, to show, hide, set up and quit Rightu.
- Rightu says when macOS doesn't let it use the microphone, opens the right settings page, and listens as soon as it is allowed.
- It follows the microphone when headphones connect or leave, and opens it again after sleep.
- Keys are shown as `⇧ ⌘ Space`. A key that can't be used is explained, and never takes a plain letter away from other apps.
- The widget stays on the screen: it grows upwards at the bottom, and comes back after a screen is unplugged.
- `t3` is found in the usual folders, and the widget says why T3 Code could not be connected.
- `bin/rightu.mjs` finds Rightu from every terminal.

### Everywhere

- The talk key can be held while you talk, or pressed once: then Rightu hears when you have finished. Until now it had to be pressed again.
- Pressing the key again right after letting go no longer loses what you say.
- To change a key, click it in the settings and press the new one. It no longer has to be typed.
- When OpenCode or T3 Code is not running, the terminal says so once, not at every try.
- The Sarvam key can be typed, and pasted with the keyboard. Until now only the Paste button worked.

## 26 December 2026

### Hands-free, and answers from the threads

After the first use by a person:

- The microphone can stay open, and no key is needed. Rightu works out what is meant for it. If something would change your work and that isn't clear, it asks "Was that for me?"
- Sound leaves the computer only while someone is talking.
- It pauses when somebody talks, and carries on if it wasn't for Rightu.
- Ask what a thread did, how something is set up or what is still open. Rightu reads the thread's own conversation, and asks the thread if the answer isn't there.
- "Ask the media session in OpenCode" goes to OpenCode only. If an app isn't connected, Rightu says so.
- OpenCode connects with one click. Subagents are left out of the list, but their requests are shown.
- Results start with what you asked for, then what failed, was not tested or is open. What you already heard is not repeated.
- Two orders in one sentence go to two places.
- "Keep it short" is followed until you ask for details.
- A thread is found by its name or project, however old it is. If Rightu can't find it, it asks and never picks another.
- "Not there, do it in the prompts thread" moves the last order.
- Silence and noise are no longer heard as words.
- A thread gets only the task, without which thread or app it was for. Short answers like "random" are written out in full.
- Numbers are read in the language of the sentence.
- Six voices to choose from in the settings.
- Choose the model and effort by voice, for a new thread or one that is there.
- "Open a new thread" opens an empty one, also in the home folder. What you say next is its task.
- Archive, bring back, rename, compact, plan mode, taking back a waiting message, and which files changed.
- OpenCode threads no longer fail when the default variant does not exist.
- "Do the same in the payments thread" and "the login one too" repeat the last order there.
- Long recordings no longer lose their end.
- Rightu waits when you stop to think, and joins the pieces.
- "Open the sidekick thread" goes to that thread, and sends nothing yet.
- "Allow always", by voice or with a button. Rightu says what that covers.
- A key turns the microphone on and off.
- A Paste button for the Sarvam key, and a message when Sarvam doesn't accept it.
- "DeepSeek V4.1 Flash" is found among many models that look alike. If a model isn't there, Rightu says which ones are.
- "Can you change the model then?" is asked back, and not sent to the agent.
- A permission is not read out again after a clear "allow it".
- Rightu ignores a recording of itself.
- "DeepSeek from OpenCode Go" and "same model, but from Hyper" use that provider.
- A new thread in T3 Code doesn't start with a model that just failed.
- `npm run record` opens a page to record test sentences with your own voice.
- The language setting is gone. Rightu follows the language you speak, and Hindi is shown in Latin letters.
- Settings in the widget, and a log of what was heard and done, kept on this computer for 14 days.

### First working app

- Hold a key, speak in English, Hindi or a mix, and Rightu starts a T3 Code thread with a clear written instruction.
- It reads out questions, permission requests, results and failures from every thread, one at a time.
- Answer by voice or by clicking. "One और two", "सारे" and "दूसरा वाला" all work.
- Say stop, change the plan, add something, or ask how things are going.
- Speaking always wins: pressing the key silences Rightu at once.
- Permission needs a clear yes. Anything else is asked again.
- `rightu` command for keyboard shortcuts and scripts.
- Keys are locked with the system keychain where there is one. Rightu asks T3 Code for access to threads only.

### OpenCode, and safer answers

- Rightu works with OpenCode as well as T3 Code. Both pass the same live checks: approve, deny, answer, change the plan, stop and follow up.
- A "yes" only counts for a request you have heard. If you name another one, or a new one arrives, Rightu reads it out first.
- Typed text and scripts can never approve anything.
- "Stop" also drops work that was still being written down.
- News that is cut off is told again, and a failure is said aloud.
- A refused Sarvam key or T3 Code token can be replaced in the widget.

### More languages

- Tamil, Telugu, Kannada, Bengali and Marathi, each mixed with English. Set `language` in the config file. The wording has not been checked by native speakers yet.

### Clearer requests

- Before a request is read out, Prism checks what it really does: delete, change, send or install. In tests, the spoken description matched the command far more often this way.
- A yes counts only after you have heard most of the request. One that has just begun is read out again.
- After a request, other news waits 8 seconds so you can answer.

### Easier to live with

- New tasks go to your main app unless you name another one.
- If Rightu asks "which project?" or "which thread?", your answer carries on with the same request.
- In threads Rightu starts in OpenCode, it says yes to plain reading by itself, such as `ls` or `cat README.md`. Only commands on a short, strict list count. Everything else is asked about.
- Updates are two sentences at most.
- Packages for Linux, Mac and Windows, and a build that tests on all three.
- On Sway, Rightu never takes over a key that is already in use.

### Tests

- Sarvam voice loop timed: about 0.64 seconds from the end of speech to the first sound.
- Checks for the T3 Code connector, understanding, status answers, code words and the voice, in `test/live`.
