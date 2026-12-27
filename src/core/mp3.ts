// Finds the frames in the MP3 sound that Sarvam sends: 24 kHz, one voice. A frame can be cut in two on the way.

/** Every frame at this rate has 576 samples. */
export const FRAME_S = 576 / 24_000;
const KBITS = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];

/** The whole frames, and the start of one that isn't complete. What is not sound, such as a title, is left out. */
export function frames(bytes: Uint8Array): { whole: Uint8Array[]; rest: Uint8Array } {
  const whole: Uint8Array[] = [];
  let at = 0;
  while (at + 4 <= bytes.length) {
    const length = frameLength(bytes, at);
    if (!length) at++;
    else if (at + length > bytes.length) break;
    else whole.push(bytes.subarray(at, (at += length)));
  }
  return { whole, rest: bytes.subarray(at) };
}

function frameLength(bytes: Uint8Array, at: number): number {
  if (bytes[at] !== 0xff || (bytes[at + 1]! & 0xfe) !== 0xf2) return 0;
  const third = bytes[at + 2]!;
  const kbits = KBITS[third >> 4]!;
  return kbits && ((third >> 2) & 3) === 1 ? kbits * 3 + ((third >> 1) & 1) : 0;
}
