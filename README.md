# Rightu

Talk to your coding agents and hear them talk back, in English, Hindi, Tamil, Telugu, Kannada, Bengali or Marathi, mixed the way you speak.

<img src="docs/rightu.png" width="420" alt="The Rightu widget with a question from T3 Code, what the user said, what Rightu said, and two threads" />

You run a few agents at once and can't watch all of them. Rightu tells you when one is done, stuck or waiting for you, and you just talk back. No key, no window to open. It works with T3 Code, which also runs Claude Code and Codex, and with OpenCode.

## What you can say

| You say | What happens |
| --- | --- |
| "Login page पे Google sign in add करो" | Starts a new thread with a clear written instruction |
| "OpenCode में README update करने का task शुरू करो" | Starts it in the app you named |
| "One और two add करो" | Answers the agent's question |
| "हाँ, कर दो" / "नहीं, मत करो" | Allows or refuses what the agent wants to do |
| "नहीं ऐसे नहीं, mock clock use करो" | Stops and starts again with the new plan |
| "उसके बाद linter भी चला देना" | Adds to the same thread |
| "रुको" / "सब रोक दो" | Stops one thread, or all of them |
| "Dark mode का क्या हुआ?" | Tells you how it is going |
| "Which port is the vicious server on?" | Looks in that project's thread, and asks the thread if the answer isn't there |
| "Add tests in the shop, and update the README in the blog" | Sends each part to the right place |

A yes only counts for a request Rightu has read out to you. If it isn't clear, it asks again.

It follows the language you speak. There is nothing to set.

### The open microphone

Rightu listens all the time and works out what is meant for it. Talk to a colleague or a video in the background is ignored. If something would change your work and it isn't clear, it asks "Was that for me?" Starting with its name always works.

Sound leaves your computer only while someone is talking. You can turn the microphone off with a right-click on the widget, or listen only while a key is held, in the settings.

## Run it

Needs Node 22.18 or newer and a [Sarvam API key](https://indus.sarvam.ai).

```bash
git clone https://github.com/Nxrnoob/rightu.git
cd rightu
npm install
npm start
```

Paste the key into the widget, then connect T3 Code and OpenCode in its settings. In T3 Code, Rightu can use threads and projects and read the list of models. It can't change settings or use files and terminals.

Everything you can say is in [docs/controls.md](docs/controls.md), and what was tested is in [docs/tested.md](docs/tested.md).

### The talk key

Only needed if you set listening to "with a key".

- **Mac, Windows and most Linux desktops:** press Ctrl or ⌘ + Shift + Space to talk, and again when you're done.
- **Sway:** set `"holdKey"` in the config file to a free key, such as `"Mod4+z"`, then hold it while you talk.
- **Any desktop:** hold the round button, or bind your own keys to `bin/rightu.mjs talk start` and `talk stop`.

### Config file

`~/.config/rightu/config.json` on Linux, `~/Library/Application Support/Rightu/config.json` on Mac, `%APPDATA%\Rightu\config.json` on Windows. It holds what the settings show, and also the main app and the permission mode. The log of what was heard and done is in the `log` folder next to it. It stays on your computer and is deleted after 14 days.

## Built with Sarvam

| Model | What it does here |
| --- | --- |
| **Saaras v4** | Turns speech into text, twice at once: one guesses the language, the other gets mixed speech right |
| **Sarvam Prism** | Works out whether you were talking to Rightu, and what you meant: new task, answer, yes, no, stop, change of plan or a question. Checks what a command would do before you are asked about it |
| **Gemma 4**, on Sarvam's Token Factory | Writes the instruction for the agent |
| **Sarvam 105B Conversations** | Turns the agent's updates into a sentence or two, and answers questions |
| **Bulbul v4 Flash** | Speaks |

The first sound usually comes 0.5 to 0.8 seconds after Rightu knows you have finished. With a key, that is when you let go. With the open microphone, it is after a pause of 0.7 seconds.

## How it fits together

```
 you ── widget ── Rightu ── Sarvam
                    │
             ┌──────┴──────┐
          T3 Code       OpenCode
```

- `src/core` listens, decides, speaks and keeps track of every thread. It doesn't depend on Electron.
- `src/connectors` has one file per coding app. A new app needs one more.
- `src/main` is the app itself: window, talk key and saved keys.
- `src/widget` is what you see.

## Tests

```bash
npm run check   # types
npm test        # no network needed
```

`test/live` runs against Sarvam and against separate copies of T3 Code and OpenCode. `test/sim` lets small models play developers who talk to Rightu and then judge it. The first timings are in [sarvam-tests](sarvam-tests/README.md).

## Status

Day 2 of the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon). Used on Linux so far. Mac and Windows packages build but have not been tried on those systems yet. What changed is in the [changelog](CHANGELOG.md), and how it was built, step by step, in the [build log](docs/build-log.md).
