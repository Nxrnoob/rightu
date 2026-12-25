export function openVoice(speaker: string): Promise<{ close(): void }>;
export function speak(voice: { close(): void }, text: string): Promise<{ pcm: Buffer; firstMs: number }>;
