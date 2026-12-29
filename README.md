# Rightu

Talk to your coding agents and hear them talk back, in English, Hindi, Tamil, Telugu, Kannada, Bengali or Marathi, mixed the way you speak.

<img src="docs/rightu.png" width="420" alt="Four sessions as bubbles, one behind another. The one in front listens with one eye shut. Below it are the words Rightu is saying, on black, and the words of the user, on blue" />

You run a few agents at once and can't watch all of them. Rightu tells you when one is done, stuck or waiting for you, and you just talk back. No key, no window to open. It works with OpenCode and with T3 Code, which runs Claude Code, Codex, GitHub Copilot and others.

## What you see

Every session that is working or waiting for you is a bubble, one behind another or side by side. One is always there: when nothing is running, the most recent. The one that talks or needs you comes to the front. The colour says where it is from: peach for Claude, blue for Gemini, light grey for OpenCode, and pink for everything else in T3 Code.

- **Words** move along as they are spoken: Rightu's on black, yours on blue. Point at them to read all of it.
- **Point at a bubble** behind to see what that session did last and how it is doing. Click it to bring it to the front.
- **When a session is done** or failed, its bubble stays until you click it.
- **+10** next to the bubbles counts the sessions there is no room for. Point at it to list them, and click one to bring it to the front. Click the number to keep the list open.
- **Pin a session** and it always stays on screen, also when it is old or quiet. Use the pin next to it, or the right mouse button on its bubble. Up to three can be pinned.
- **Hold the bubble in front** to talk. Click it to make Rightu quiet. If its session is done, the next one takes its place.
- **Drag a bubble** to move Rightu. Clicks beside the bubbles go to the app behind, on Mac and Windows.
- **Questions and permissions** come with their answers next to them. You can click or say them.

The faces show what is going on:

- **Listening:** it turns to the right, shuts one eye, and thin sound waves run to its ear.
- **Thinking** about what you said: it looks up, with three dots beside its head.
- **Working:** a small ring turns at its top left, and its eyes move as if it reads.
- **Needs you:** two small hops, again every 7 seconds.
- **Failed:** a sad face.
- **Microphone off:** it sleeps.

In the settings, **Size** makes everything smaller or bigger, and **Sessions** puts the bubbles side by side.

## What you can say

| You say | What happens |
| --- | --- |
| "Login page-ல Google sign in add பண்ணு" | Starts a new thread with a clear written instruction |
| "OpenCode-ல README update பண்ற task ஆரம்பி" | Starts it in the app you named |
| "One-உம் two-உம் add பண்ணு" | Answers the agent's question |
| "ஆமா, பண்ணு" / "வேண்டாம், பண்ணாத" | Allows or refuses what the agent wants to do |
| "Allow always" | The agent won't ask about this kind of command again |
| "இல்ல, அப்படி வேண்டாம், mock clock use பண்ணு" | Stops and starts again with the new plan |
| "அதுக்கு அப்புறம் linter-உம் run பண்ணு" | Adds to the same thread |
| "நிறுத்து" / "எல்லாத்தையும் நிறுத்து" | Stops one thread, or all of them |
| "Dark mode எப்படி போகுது?" | Tells you how it is going |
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
| Turn listening all the time on or off | ⌥ ⇧ ⌘ Space | Ctrl + Shift + Alt + Space |
| Talk, and press again when you're done | ⇧ ⌘ Space | Ctrl + Shift + Space |

You hear two short notes: going up for on, going down for off. The talk key also works while listening is off.

**Listen** in the settings has three ways:

- **All the time.** Just talk. The talk key works too: press it once.
- **Hold the key.** Hold the talk key while you talk, and let go when you are done. A quick tap only makes Rightu quiet. On Mac and Sway.
- **Press the key.** Press the talk key once and talk. Rightu hears when you stop, and gets to work. Press again to finish sooner. When nobody talks for 8 seconds, it stops listening.

Both keys can be changed in the settings, or left empty. Click the field and press the keys. Esc keeps the old one, and × leaves it empty. On Sway they are empty at first. For other tools there is `bin/rightu.mjs mic toggle` and `bin/rightu.mjs talk toggle`.

## Get it

[Download Rightu](https://github.com/Nxrnoob/rightu/releases/latest) for Mac, Windows or Linux. You need a [Sarvam API key](https://indus.sarvam.ai).

Or run it from source, with Node 22.18 or newer:

```bash
git clone https://github.com/Nxrnoob/rightu.git
cd rightu
npm install
npm start
```

The first start asks for the Sarvam key, connects your apps, and lets you practice one permission with a pretend agent. **Introduction** in the settings shows it again.

### The key in a file

You can also put the key in a file called `.env` in the `rightu` folder before you start it:

```bash
echo "SARVAM_API_KEY=your-key" > .env
```

If you use a packaged app instead of the source, put the `.env` file next to `config.json` (see [Config file](#config-file)).

### On a Mac

macOS asks once whether Rightu may use the microphone. If you said no, the widget has a button that opens the right page in System Settings, and Rightu starts listening as soon as you turn it on. When you run it from source, the switch can carry the name of your terminal.

Rightu is not in the Dock. Its icon in the menu bar shows and hides the widget, and has the settings and Quit.

### Connect your coding apps

To connect one later, point at Rightu, open the settings with the round button next to the bubble, and click **Connect**. In T3 Code, Rightu can use threads and projects and read the list of models. It can't change settings or use files and terminals.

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

The first sound usually comes 0.5 to 0.8 seconds after Rightu knows you have finished. When you hold the key, that is when you let go. Otherwise it is after a pause of 0.7 seconds. Speech then waits another 0.2 seconds, so that a piece of sound can come late without a gap. On a poor connection it learns to wait longer.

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
node build.mjs && node test/app/mac.mjs   # the real app on a Mac, with a pretend microphone
node test/app/bubbles.mjs   # the real app with pretend sessions, used with the mouse
node test/app/sessions.mjs   # the hidden and pinned sessions, with a pretend OpenCode
node test/app/welcome.mjs   # the first start and the introduction
npm run pack && node test/app/packed.mjs   # the packaged app
```

`test/live` runs against Sarvam (its voice tests need `ffmpeg`) and against separate copies of T3 Code and OpenCode. `test/sim` lets small models play developers who talk to Rightu and then judge it. The first timings are in [sarvam-tests](sarvam-tests/README.md).

## More

- [What you can do by voice](docs/controls.md)
- [What was tested](docs/tested.md)
- [Changelog](CHANGELOG.md) and [build log](docs/build-log.md)
