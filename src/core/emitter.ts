/** A tiny typed event emitter. A handler that throws never stops the others. */
export class Emitter<Events extends { [K in keyof Events]: (...args: never[]) => void }> {
  #handlers = new Map<keyof Events, Set<(...args: never[]) => void>>();

  on<E extends keyof Events>(event: E, handler: Events[E]): () => void {
    const set = this.#handlers.get(event) ?? new Set();
    this.#handlers.set(event, set);
    set.add(handler);
    return () => set.delete(handler);
  }

  protected emit<E extends keyof Events>(event: E, ...args: Parameters<Events[E]>): void {
    for (const handler of this.#handlers.get(event) ?? []) {
      try {
        handler(...args);
      } catch (error) {
        console.error(`handler for "${String(event)}" failed:`, error);
      }
    }
  }
}
