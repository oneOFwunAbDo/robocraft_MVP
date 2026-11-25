import type { PushMessage, PushPort, PushResult } from '@friday/adapter-kit';
import { describeRingContract, FakePush } from '@friday/test-kit';
import { describe, expect, it } from 'vitest';
import { PushRing } from './index.js';

/** Push that can't reach one member, keyed by the memberId the ring puts in the data. */
class MemberPush implements PushPort {
  readonly sent: PushMessage[] = [];
  async send(_token: string, message: PushMessage): Promise<PushResult> {
    this.sent.push(message);
    return message.data.memberId === 'm-away'
      ? { status: 'invalid-token' }
      : { status: 'sent', messageId: 'x' };
  }
}

describeRingContract('push', () => ({
  port: new PushRing(new MemberPush(), 30),
  reachableMemberId: 'm-here',
  unreachableMemberId: 'm-away',
}));

describe('PushRing', () => {
  it('sends a high-priority data push to every device, then cancels on the ones that rang', async () => {
    const push = new FakePush();
    const ring = new PushRing(push, 30);
    await ring.ring({
      tenantId: 't',
      memberId: 'm',
      callSessionId: 'call-1',
      deviceTokens: ['phone', 'tablet'],
      reason: 'Approve 640 JOD',
      approvalId: 'a-1',
    });
    expect(push.sent.map((s) => s.deviceToken)).toEqual(['phone', 'tablet']);
    expect(push.sent[0]?.message).toMatchObject({
      kind: 'data',
      priority: 'high',
      data: { type: 'call.incoming', callSessionId: 'call-1', approvalId: 'a-1' },
    });
    await ring.cancel('call-1');
    expect(push.sent.slice(2).map((s) => s.message.data.type)).toEqual([
      'call.cancel',
      'call.cancel',
    ]);
  });

  it('is unreachable without devices', async () => {
    const ring = new PushRing(new FakePush(), 30);
    await expect(
      ring.ring({
        tenantId: 't',
        memberId: 'm',
        callSessionId: 'c',
        deviceTokens: [],
        reason: 'r',
      }),
    ).resolves.toMatchObject({ status: 'unreachable' });
  });
});
