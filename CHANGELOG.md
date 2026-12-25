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
- Keys are kept in the system keychain. Rightu asks T3 Code for access to threads only.

### Tests

- Sarvam voice loop timed: about 0.64 seconds from the end of speech to the first sound.
- Checks for the T3 Code connector, understanding, status answers, code words and the voice, in `test/live`.
