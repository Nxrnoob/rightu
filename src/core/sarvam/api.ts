// Sarvam's HTTP models: 105B Conversations writes, Prism decides.

export class SarvamError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type PrismQuestion =
  | { type: "noul"; instructions: string }
  | { type: "choice"; instructions: string; criteria: Record<string, string> };

export type PrismAnswer = { type: "noul"; noul: number } | { type: "choice"; choice: string; probabilities: Record<string, number> };

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface WriteOptions {
  maxTokens?: number;
  temperature?: number;
  model?: string;
  signal?: AbortSignal;
}

const BASE = "https://api.sarvam.ai/v2";

export class SarvamApi {
  #key: string;

  constructor(key: string) {
    this.#key = key;
  }

  /** Answers typed questions about one input. Every question goes in the same request. */
  async decide<Q extends Record<string, PrismQuestion>>(
    state: unknown,
    questions: Q,
  ): Promise<{ [K in keyof Q]: Extract<PrismAnswer, { type: Q[K]["type"] }> }> {
    const response = await this.#post("/systemone", { model: "sarvam-prism", state, questions }, 6000);
    return ((await response.json()) as { answers: { [K in keyof Q]: Extract<PrismAnswer, { type: Q[K]["type"] }> } }).answers;
  }

  /** Streams a reply, one full sentence at a time, because Bulbul sounds best with whole sentences. */
  async *sentences(messages: ChatMessage[], options: WriteOptions = {}): AsyncGenerator<string> {
    let waiting = "";
    for await (const piece of this.#stream(messages, options)) {
      waiting += piece;
      for (let end = sentenceEnd(waiting); end > 0; end = sentenceEnd(waiting)) {
        const sentence = waiting.slice(0, end).trim();
        waiting = waiting.slice(end);
        if (sentence) yield sentence;
      }
    }
    if (waiting.trim()) yield waiting.trim();
  }

  async write(messages: ChatMessage[], options: WriteOptions = {}): Promise<string> {
    let text = "";
    for await (const piece of this.#stream(messages, options)) text += piece;
    return text.trim();
  }

  async *#stream(messages: ChatMessage[], options: WriteOptions): AsyncGenerator<string> {
    const body = {
      model: options.model ?? "sarvam-105b-conversations",
      messages,
      stream: true,
      temperature: options.temperature ?? 0.3,
      max_tokens: options.maxTokens ?? 160,
      // The other models think first, and would spend the whole answer on it.
      ...(options.model && { reasoning_effort: "none" }),
    };
    const response = await this.#post("/chat/completions", body, 20_000, options.signal);
    const decoder = new TextDecoder();
    let rest = "";
    for await (const chunk of response.body ?? []) {
      rest += decoder.decode(chunk as Uint8Array, { stream: true });
      const lines = rest.split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:") || line.includes("[DONE]")) continue;
        const piece = (JSON.parse(line.slice(5)) as { choices?: { delta?: { content?: string } }[] }).choices?.[0]?.delta?.content;
        if (piece) yield piece;
      }
    }
  }

  async #post(path: string, body: unknown, timeout: number, signal?: AbortSignal): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const limit = AbortSignal.timeout(timeout);
      let response: Response;
      try {
        response = await fetch(BASE + path, {
          method: "POST",
          headers: { "api-subscription-key": this.#key, "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: signal ? AbortSignal.any([signal, limit]) : limit,
        });
      } catch (error) {
        if (signal?.aborted) throw error;
        if (attempt < 1) continue;
        throw new SarvamError("Can't reach Sarvam. Check the internet connection.", 0);
      }
      if (response.ok) return response;
      const limited = response.status === 429;
      const retry = (limited && attempt < 3) || (response.status >= 500 && attempt < 1);
      await response.body?.cancel();
      if (!retry) throw new SarvamError(problem(response.status), response.status);
      await new Promise((resolve) => setTimeout(resolve, limited ? 800 * 2 ** attempt : 400));
    }
  }
}

export function problem(status: number): string {
  if (status === 401 || status === 403) return "Sarvam did not accept the API key.";
  if (status === 402) return "The Sarvam credits have run out.";
  if (status === 429) return "Sarvam is rate limiting this key. Try again in a moment.";
  return `Sarvam answered with an error (${status || "no response"}).`;
}

/** Where the first full sentence ends, or 0. Skips dots inside "auth.ts" and "v2.1", and after list numbers like "1." */
export function sentenceEnd(text: string): number {
  const match = /(?<!(?:^|\s)\d{1,2})(?<![.!?।])[.!?।]+["')\]]*(?=\s)/.exec(text);
  return match ? match.index + match[0].length : 0;
}
