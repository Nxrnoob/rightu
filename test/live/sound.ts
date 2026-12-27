// Turns Rightu's voice into what a microphone would send. Needs ffmpeg.
import { execFileSync } from "node:child_process";
import { MIC_RATE } from "../../src/core/sarvam/ears.ts";

export function toMicSound(mp3: Uint8Array[]): Uint8Array {
  return new Uint8Array(execFileSync("ffmpeg", ["-v", "error", "-f", "mp3", "-i", "-", "-ac", "1", "-ar", String(MIC_RATE), "-f", "s16le", "-"], { input: Buffer.concat(mp3), maxBuffer: 1 << 28 }));
}
