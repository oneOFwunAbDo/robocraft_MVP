import type { Job, QueuePort, SendOptions } from '@friday/adapter-kit';

interface Pending {
  readonly job: Job<unknown>;
  readonly runAt: number;
  readonly singletonKey?: string;
  attempts: number;
}

/**
 * An in-memory queue with a manual clock. Nothing runs until the test calls
 * `runDue()` or `advance()`, so timing-based flows (escalation ladders) are deterministic.
 */
export class FakeQueue implements QueuePort {
  now = 0;
  readonly pending: Pending[] = [];
  readonly schedules = new Map<string, { queue: string; cron: string; data: unknown }>();
  readonly failures: { queue: string; error: unknown }[] = [];
  readonly #handlers = new Map<string, (job: Job<unknown>) => Promise<void>>();
  #seq = 0;

  async send<T>(queue: string, data: T, options: SendOptions = {}): Promise<string | null> {
    if (
      options.singletonKey &&
      this.pending.some((p) => p.job.queue === queue && p.singletonKey === options.singletonKey)
    ) {
      return null;
    }
    const id = `job-${++this.#seq}`;
    this.pending.push({
      job: { id, queue, data },
      runAt: this.now + (options.delaySeconds ?? 0) * 1000,
      ...(options.singletonKey ? { singletonKey: options.singletonKey } : {}),
      attempts: 0,
    });
    return id;
  }

  async work<T>(queue: string, handler: (job: Job<T>) => Promise<void>): Promise<void> {
    this.#handlers.set(queue, handler as (job: Job<unknown>) => Promise<void>);
  }

  async schedule(queue: string, key: string, cron: string, data: unknown): Promise<void> {
    this.schedules.set(`${queue}:${key}`, { queue, cron, data });
  }

  async unschedule(queue: string, key: string): Promise<void> {
    this.schedules.delete(`${queue}:${key}`);
  }

  async stop(): Promise<void> {}

  /** Fires a schedule now, as if its cron time arrived. */
  async trigger(queue: string, key: string): Promise<void> {
    const s = this.schedules.get(`${queue}:${key}`);
    if (!s) throw new Error(`No schedule ${queue}:${key}`);
    await this.send(queue, s.data);
    await this.runDue();
  }

  /** Runs every job that is due, including jobs those jobs send, until none are left. Returns how many ran. */
  async runDue(): Promise<number> {
    let ran = 0;
    for (;;) {
      const index = this.pending.findIndex(
        (p) => p.runAt <= this.now && this.#handlers.has(p.job.queue),
      );
      if (index < 0) return ran;
      const [item] = this.pending.splice(index, 1);
      if (!item) return ran;
      ran++;
      try {
        await this.#handlers.get(item.job.queue)?.(item.job);
      } catch (error) {
        this.failures.push({ queue: item.job.queue, error });
        if (++item.attempts < 3) this.pending.push({ ...item, runAt: this.now + 1000 });
      }
    }
  }

  /** Moves the clock forward and runs what became due. */
  async advance(ms: number): Promise<number> {
    this.now += ms;
    return this.runDue();
  }
}
