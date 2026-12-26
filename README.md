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
| "Allow always" | The agent won't ask about this kind of command again |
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

Sound leaves your computer only while someone is talking.

### Keys

| | Mac | Windows and most Linux desktops |
| --- | --- | --- |
| Turn listening all the time on or off | ⌘ + Shift + Option + Space | Ctrl + Shift + Alt + Space |
| Talk, and press again when you're done | ⌘ + Shift + Space | Ctrl + Shift + Space |

You hear two short notes: going up for on, going down for off. The talk key also works while listening is off.

Both keys can be changed in the settings. On Sway they are empty at first, and are written like `Mod4+z`. There, you hold the talk key while you speak. For other tools there is `bin/rightu.mjs mic toggle` and `bin/rightu.mjs talk toggle`.

## Run it

Needs Node 22.18 or newer and a [Sarvam API key](https://indus.sarvam.ai).

```bash
git clone https://github.com/Nxrnoob/rightu.git
cd rightu
npm install
npm start
```

### The Sarvam key

Copy it, click **Paste** in the widget, then **Save**. Rightu tells you if Sarvam doesn't accept it.

Or put it in a file called `.env` in the `rightu` folder before you start it:

```bash
echo "SARVAM_API_KEY=your-key" > .env
```

If you use a packaged app instead of the source, put the `.env` file next to `config.json` (see [Config file](#config-file)).

### Connect your coding apps

Open the settings with ⚙ and click **Connect** next to T3 Code and OpenCode. In T3 Code, Rightu can use threads and projects and read the list of models. It can't change settings or use files and terminals.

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

## More

- [What you can do by voice](docs/controls.md)
- [What was tested](docs/tested.md)
- [Changelog](CHANGELOG.md) and [build log](docs/build-log.md)
