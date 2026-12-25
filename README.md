# Rightu

Talk to your coding agents and hear them talk back, in English, Hindi, Tamil, Telugu, Kannada, Bengali or Marathi, mixed the way you speak.

<img src="docs/rightu.png" width="420" alt="The Rightu widget with a question from T3 Code, what the user said, what Rightu said, and two threads" />

You run a few agents at once and can't watch all of them. Rightu tells you when one is done, stuck or waiting for you, and you answer by voice. It works with T3 Code, which also runs Claude Code and Codex, and with OpenCode.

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

A yes only counts for a request Rightu has read out to you. If it isn't clear, it asks again.

It listens in Hindi and English to begin with. For another language, set `language` in the config file to `ta-IN`, `te-IN`, `kn-IN`, `bn-IN` or `mr-IN`. English still works alongside it.

## Run it

Needs Node 22.18 or newer and a [Sarvam API key](https://indus.sarvam.ai).

```bash
git clone https://github.com/Nxrnoob/rightu.git
cd rightu
npm install
npm start
```

Paste the key into the widget, then click **Connect T3 Code**. Rightu gets access to threads only, not to settings, files or terminals.

### The talk key

- **Mac, Windows and most Linux desktops:** press Ctrl or ⌘ + Shift + Space to talk, and again when you're done.
- **Sway:** set `"holdKey"` in the config file to a free key, such as `"Mod4+z"`, then hold it while you talk.
- **Any desktop:** hold the round button, or bind your own keys to `bin/rightu.mjs talk start` and `talk stop`.

### OpenCode

```bash
OPENCODE_SERVER_PASSWORD=choose-one opencode serve --port 4096
```

Set `"enabled": true` under `opencode` in the config file, and start Rightu with the same `OPENCODE_SERVER_PASSWORD`.

### Config file

`~/.config/rightu/config.json` on Linux, `~/Library/Application Support/Rightu/config.json` on Mac, `%APPDATA%\Rightu\config.json` on Windows. It holds the language, voice, shortcut, main app and permission mode.

## Built with Sarvam

| Model | What it does here |
| --- | --- |
| **Saaras v4** | Turns speech into text while you talk. Gets the project's own names to listen for |
| **Sarvam Prism** | Works out what you meant: new task, answer, yes, no, stop, change of plan or a question. Checks what a command would do before you are asked about it |
| **Sarvam 105B Conversations** | Writes the instruction for the agent, and turns its updates into a sentence or two |
| **Bulbul v4 Flash** | Speaks |

The first sound comes 0.55 to 0.75 seconds after the end of your sentence in normal use.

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

`test/live` runs against Sarvam and against separate copies of T3 Code and OpenCode. The first timings are in [sarvam-tests](sarvam-tests/README.md).

## Status

Day 2 of the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon). Used on Linux so far. Mac and Windows packages build but have not been tried on those systems yet. What changed and when is in the [changelog](CHANGELOG.md).
