import { definePort } from '../port.js';

export interface PushMessage {
  /** "data" wakes the app without showing anything (used to ring). "notification" is shown by the OS. */
  readonly kind: 'data' | 'notification';
  readonly priority: 'high' | 'normal';
  readonly data: Readonly<Record<string, string>>;
  readonly notification?: { readonly title: string; readonly body: string };
  readonly ttlSeconds?: number;
}

export type PushResult =
  | { readonly status: 'sent'; readonly messageId: string }
  /** The device token is dead: the caller should delete it. */
  | { readonly status: 'invalid-token' }
  | { readonly status: 'failed'; readonly reason: string; readonly retryable: boolean };

/** Contract: expected outcomes (like a dead token) are results, not exceptions. */
export interface PushPort {
  send(deviceToken: string, message: PushMessage): Promise<PushResult>;
}
export const PushPort = definePort<PushPort>('push');
