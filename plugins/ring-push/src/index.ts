import {
  defineAdapter,
  definePlugin,
  PushPort,
  RingPort,
  type RingRequest,
  type RingResult,
} from '@friday/adapter-kit';
import { z } from 'zod';

/**
 * RingPort through PushPort: a high-priority data push wakes the Android app, which shows the
 * incoming call with ConnectionService (ADR-0003). The app then answers through the API.
 */
export class PushRing implements RingPort {
  readonly #rung = new Map<string, readonly string[]>();

  constructor(
    private readonly push: PushPort,
    private readonly ttlSeconds: number,
  ) {}

  async ring(request: RingRequest): Promise<RingResult> {
    if (request.deviceTokens.length === 0)
      return { status: 'unreachable', reason: 'no Android device registered' };
    const data: Record<string, string> = {
      type: 'call.incoming',
      callSessionId: request.callSessionId,
      memberId: request.memberId,
      reason: request.reason.slice(0, 500),
      ...(request.approvalId ? { approvalId: request.approvalId } : {}),
    };
    const results = await Promise.all(
      request.deviceTokens.map((token) =>
        this.push.send(token, {
          kind: 'data',
          priority: 'high',
          ttlSeconds: this.ttlSeconds,
          data,
        }),
      ),
    );
    const delivered = request.deviceTokens.filter((_, i) => results[i]?.status === 'sent');
    if (delivered.length === 0) {
      const reasons = results.map((r) => (r.status === 'failed' ? r.reason : r.status));
      return { status: 'unreachable', reason: `push failed: ${reasons.join('; ')}` };
    }
    this.#rung.set(request.callSessionId, delivered);
    return { status: 'ringing' };
  }

  /** Tells the phones to stop ringing (answered elsewhere, timed out or cancelled). */
  async cancel(callSessionId: string): Promise<void> {
    const tokens = this.#rung.get(callSessionId);
    if (!tokens) return;
    this.#rung.delete(callSessionId);
    await Promise.all(
      tokens.map((token) =>
        this.push.send(token, {
          kind: 'data',
          priority: 'high',
          ttlSeconds: this.ttlSeconds,
          data: { type: 'call.cancel', callSessionId },
        }),
      ),
    );
  }
}

export default definePlugin({
  id: 'ring-push',
  version: '0.1.0',
  factories: [
    defineAdapter({
      port: RingPort,
      id: 'push',
      configSchema: z.object({ ttlSeconds: z.coerce.number().int().min(5).max(120).default(30) }),
      create: async (cfg, ctx) => new PushRing(await ctx.resolve(PushPort), cfg.ttlSeconds),
    }),
  ],
});
