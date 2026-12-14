import { BrainClient, socketUrl } from '@friday/api-client';
import { TextQueue } from './queue.js';

export interface Turn {
  readonly id: string;
  readonly text: AsyncIterable<string>;
  cancel(): void;
}

/**
 * The worker's line to core (brain protocol): what the person says goes in, Friday's reply streams
 * back per turn. Core decides everything; the worker only listens and speaks.
 */
export class BrainBridge {
  readonly #client: BrainClient;
  readonly #turns = new Map<string, TextQueue>();
  readonly ready: Promise<void>;

  constructor(
    coreUrl: string,
    token: string,
    callSessionId: string,
    private readonly lang: 'en' | 'ar',
    events: { onHangup(): void; onError(message: string): void },
  ) {
    this.#client = new BrainClient(socketUrl(coreUrl, '/brain', token), callSessionId, {
      onDelta: (turnId, text) => this.#queue(turnId).push(text),
      onDone: (turnId) => {
        this.#queue(turnId).end();
        this.#turns.delete(turnId);
      },
      onError: (_code, message) => {
        for (const q of this.#turns.values()) q.end();
        events.onError(message);
      },
      onAction: (action) => {
        if (action === 'hangup') events.onHangup();
      },
      onClose: () => {
        for (const q of this.#turns.values()) q.end();
      },
    });
    this.ready = this.#client.ready;
  }

  /** Core greets first, as soon as the line opens. */
  greeting(): AsyncIterable<string> {
    return this.#queue('greeting');
  }

  turn(text: string): Turn {
    const id = this.#client.turn(text, this.lang);
    const queue = this.#queue(id);
    return {
      id,
      text: queue,
      cancel: () => {
        if (!queue.ended) this.#client.cancel();
        queue.end();
      },
    };
  }

  close(): void {
    this.#client.close('hangup');
  }

  #queue(turnId: string): TextQueue {
    let q = this.#turns.get(turnId);
    if (!q) {
      q = new TextQueue();
      this.#turns.set(turnId, q);
    }
    return q;
  }
}
