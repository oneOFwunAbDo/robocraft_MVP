import type { PushMessage, PushPort, PushResult } from '@friday/adapter-kit';

export class FakePush implements PushPort {
  readonly sent: { deviceToken: string; message: PushMessage }[] = [];
  /** Tokens that answer `invalid-token`, like an uninstalled app. */
  readonly invalidTokens = new Set<string>();
  #failures: PushResult[] = [];

  /** Make the next send fail. */
  failNext(reason = 'fake failure', retryable = true): this {
    this.#failures.push({ status: 'failed', reason, retryable });
    return this;
  }

  async send(deviceToken: string, message: PushMessage): Promise<PushResult> {
    if (this.invalidTokens.has(deviceToken)) return { status: 'invalid-token' };
    const failure = this.#failures.shift();
    if (failure) return failure;
    this.sent.push({ deviceToken, message });
    return { status: 'sent', messageId: `fake-push-${this.sent.length}` };
  }
}
