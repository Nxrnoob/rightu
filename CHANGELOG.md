# Changelog

## 26 December 2026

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

### Easier to live with

- New tasks go to your main app unless you name another one.
- If Rightu asks "which project?" or "which thread?", your answer carries on with the same request.
- OpenCode no longer asks before plain reading inside the project. Anything that writes, deletes, runs something else or touches secrets still asks.
- Updates are two sentences at most.
- Packages for Linux, Mac and Windows, and a build that tests on all three.

### Tests

- Sarvam voice loop timed: about 0.64 seconds from the end of speech to the first sound.
- Checks for the T3 Code connector, understanding, status answers, code words and the voice, in `test/live`.
