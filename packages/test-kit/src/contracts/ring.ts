import type { RingPort, RingRequest } from '@friday/adapter-kit';
import { describe, expect, it } from 'vitest';

export interface RingContractSetup {
  readonly port: RingPort;
  readonly reachableMemberId: string;
  readonly unreachableMemberId: string;
}

const request = (memberId: string): RingRequest => ({
  tenantId: '00000000-0000-4000-8000-000000000001',
  memberId,
  callSessionId: `contract-${memberId}`,
  deviceTokens: ['contract-device'],
  reason: 'Contract test call',
});

/** Every RingPort adapter must pass this (adapters.md §6). */
export function describeRingContract(
  name: string,
  setup: () => Promise<RingContractSetup> | RingContractSetup,
): void {
  describe(`RingPort contract: ${name}`, () => {
    it('starts ringing a reachable member', async () => {
      const { port, reachableMemberId } = await setup();
      await expect(port.ring(request(reachableMemberId))).resolves.toEqual({ status: 'ringing' });
    });

    it('reports an unreachable member as a result, not an exception', async () => {
      const { port, unreachableMemberId } = await setup();
      await expect(port.ring(request(unreachableMemberId))).resolves.toMatchObject({
        status: 'unreachable',
      });
    });

    it('cancel is idempotent', async () => {
      const { port, reachableMemberId } = await setup();
      const req = request(reachableMemberId);
      await port.ring(req);
      await port.cancel(req.callSessionId);
      await expect(port.cancel(req.callSessionId)).resolves.toBeUndefined();
    });
  });
}
