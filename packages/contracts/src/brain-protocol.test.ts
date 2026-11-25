import { describe, expect, it } from 'vitest';
import { BRAIN_PROTOCOL_VERSION, WorkerToCore } from './brain-protocol.js';

describe('brain protocol', () => {
  it('accepts a valid open message', () => {
    const msg = {
      type: 'brain.open',
      version: BRAIN_PROTOCOL_VERSION,
      callSessionId: '0b8a3a8e-5b5c-4c1e-9f5e-1a2b3c4d5e6f',
    };
    expect(WorkerToCore.parse(msg)).toEqual(msg);
  });

  it('rejects an open message from a newer protocol version', () => {
    const msg = {
      type: 'brain.open',
      version: 99,
      callSessionId: '0b8a3a8e-5b5c-4c1e-9f5e-1a2b3c4d5e6f',
    };
    expect(WorkerToCore.safeParse(msg).success).toBe(false);
  });

  it('rejects unknown message types', () => {
    expect(WorkerToCore.safeParse({ type: 'brain.dance' }).success).toBe(false);
  });
});
