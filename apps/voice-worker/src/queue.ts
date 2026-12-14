/** A one-reader async queue: deltas pushed in, read with for-await, ended once. */
export class TextQueue implements AsyncIterable<string> {
  readonly #items: string[] = [];
  #ended = false;
  #wake: (() => void) | null = null;

  push(text: string): void {
    if (this.#ended) return;
    this.#items.push(text);
    this.#wake?.();
  }

  end(): void {
    this.#ended = true;
    this.#wake?.();
  }

  get ended(): boolean {
    return this.#ended;
  }

  async *[Symbol.asyncIterator](): AsyncIterator<string> {
    while (true) {
      const next = this.#items.shift();
      if (next !== undefined) {
        yield next;
        continue;
      }
      if (this.#ended) return;
      await new Promise<void>((resolve) => {
        this.#wake = resolve;
      });
      this.#wake = null;
    }
  }
}
