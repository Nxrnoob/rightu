# Rightu

Talk to your coding agent, and hear it talk back.

Rightu is a small desktop app that sits on top of the coding agents you already use. You give it a task by voice, in English or mixed Hindi and English. It passes the task to your agent, tells you how the work is going, and asks you before the agent does something that needs approval.

Built for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon).

![Sketch of the main screen](main-screen-sketch.png)

## Status

Early work, started on December 25, 2026. The app itself isn't built yet. The connections to T3 Code and OpenCode have been tested, and the test scripts are in [connection-tests](connection-tests).

## What it will do

- Take a task by voice and send it to your coding agent
- Speak short updates while the agent works
- Let you interrupt, stop or redirect the agent
- Let you approve or deny an action by voice
- Tell you how your other threads are doing

## How it works

1. You hold a key and talk.
2. Your speech is turned into text and cleaned up into a clear instruction.
3. A connector sends it to the coding agent.
4. The agent's progress comes back as events, and Rightu speaks the ones that matter.

The full picture is in [architecture.excalidraw](architecture.excalidraw), which opens on [excalidraw.com](https://excalidraw.com).

## Sarvam models

| Model | Used for |
| --- | --- |
| Saaras v4 | Turning your speech into text |
| Sarvam 105B Conversations | Writing the instruction and the spoken replies |
| Sarvam Prism | Deciding what you meant and which updates to speak |
| Bulbul v4 Flash | Speaking the replies |

## Coding agents

The first version connects to T3 Code and OpenCode. T3 Code also reaches Claude Code, Codex and Pi.

## Your API key

Rightu will use your own Sarvam API key, read from `SARVAM_API_KEY`. Your audio, your words and the agent's replies are sent to Sarvam. Replies can contain code.
