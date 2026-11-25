import { definePort } from '../port.js';

export interface Job<T> {
  readonly id: string;
  readonly queue: string;
  readonly data: T;
}

export interface SendOptions {
  readonly delaySeconds?: number;
  /** Drops the send if a job with this key is already waiting. */
  readonly singletonKey?: string;
}

/**
 * Durable jobs and schedules (QueuePort/SchedulerPort in adapters.md §3).
 * Contract: a job whose handler throws is retried later; handlers must be idempotent.
 */
export interface QueuePort {
  send<T>(queue: string, data: T, options?: SendOptions): Promise<string | null>;
  work<T>(queue: string, handler: (job: Job<T>) => Promise<void>): Promise<void>;
  /** Runs `queue` on a cron schedule. `key` lets one queue have one schedule per tenant. */
  schedule(
    queue: string,
    key: string,
    cron: string,
    data: unknown,
    options?: { tz?: string },
  ): Promise<void>;
  unschedule(queue: string, key: string): Promise<void>;
  stop(): Promise<void>;
}
export const QueuePort = definePort<QueuePort>('queue');
