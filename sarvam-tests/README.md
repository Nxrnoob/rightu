# Sarvam tests

Both need Node 22 or newer and `SARVAM_API_KEY` in `.env`. `sarvam.mjs` is the small client they share.

```bash
node sarvam-tests/voice-turn.mjs 2
node sarvam-tests/director.mjs
```

## voice-turn.mjs

Runs one full turn: speech in, transcript, decision, reply, speech out. The first argument is the number of runs, the second is the speech language (`hi-IN` by default, or `auto`).

| Step | Model |
| --- | --- |
| Speech to text | Saaras v4, realtime |
| Which options were picked | Sarvam Prism |
| Reply | Sarvam 105B Conversations |
| Text to speech | Bulbul v4 Flash |

Results, 26 December 2026.

Three sentences (Hinglish, Hindi with English terms, English), two runs each, `hi-IN`. Times are medians, with the slowest in brackets.

| Step | Time |
| --- | --- |
| Transcript after speech ends | 128 ms (146 ms) |
| Decision | 234 ms (538 ms) |
| Full reply | 259 ms (1161 ms) |
| First audio | 119 ms (129 ms) |
| Silence at the start of the audio | 128 ms (142 ms) |
| **Speech ends to voice heard** | **635 ms (1525 ms)** |

The right options were picked in 6 of 6 turns.

With `auto`, "one और two" was transcribed as "1 OR 2". With `hi-IN` it was "1 और 2".

## director.mjs

Checks what the voice director needs from the models. Results, 26 December 2026, one run:

| Check | Model | Result |
| --- | --- | --- |
| Sort a sentence into new task, follow-up, redirect, stop, status or talk | Prism | 14 of 14 |
| Approval: a clear yes, a clear no, or unclear | Prism | 10 of 10 |
| Code words heard, with a word list | Saaras v4 | 7 of 9 |
| Code words heard, without a word list | Saaras v4 | 2 of 9 |
| Write the instruction for the agent | 105B Conversations | about 0.5 s |
| Turn an agent event into one spoken sentence | 105B Conversations | about 0.6 s |

"kubectl" was heard as "QCTL" both times.

## Limits

The input speech is generated with Bulbul. Microphone audio, background noise and playback delay are not covered. The sentences were written for the test.
