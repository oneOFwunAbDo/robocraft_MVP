import type { PushMessage, PushPort } from '@friday/adapter-kit';
import { describe, expect, it } from 'vitest';

export interface PushContractSetup {
  readonly port: PushPort;
  /** A token the adapter will deliver to. */
  readonly validToken: string;
  /** A token the vendor reports as unregistered. */
  readonly invalidToken: string;
}

const ring: PushMessage = {
  kind: 'data',
  priority: 'high',
  data: { type: 'call.incoming', callSessionId: 'contract-test' },
  ttlSeconds: 30,
};

/** Every PushPort adapter must pass this (adapters.md §6). */
export function describePushContract(
  name: string,
  setup: () => Promise<PushContractSetup> | PushContractSetup,
): void {
  describe(`PushPort contract: ${name}`, () => {
    it('sends a high-priority data message', async () => {
      const { port, validToken } = await setup();
      const result = await port.send(validToken, ring);
      expect(result.status).toBe('sent');
      if (result.status === 'sent') expect(result.messageId).not.toBe('');
    });

    it('reports a dead token as a result, not an exception', async () => {
      const { port, invalidToken } = await setup();
      await expect(port.send(invalidToken, ring)).resolves.toEqual({ status: 'invalid-token' });
    });
  });
}
