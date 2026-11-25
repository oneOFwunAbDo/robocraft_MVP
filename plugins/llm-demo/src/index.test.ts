import { describeLlmContract } from '@friday/test-kit';
import { describe, expect, it } from 'vitest';
import { DemoLlm, respond } from './index.js';

describeLlmContract('demo', () => ({ port: new DemoLlm(0) }));

const tools = (...ids: string[]) => ids.map((id) => ({ id, description: id, inputSchema: {} }));
const flour = {
  sku: 'flour-25kg',
  name: 'Flour',
  unit: 'bags',
  stock: 4,
  onOrder: 0,
  reorderPoint: 15,
  target: 44,
  low: true,
};

describe('demo model', () => {
  it('runs the stock check story in the background', () => {
    const t = tools('inventory.check', 'supplier.quote', 'supplier.placeOrder');
    expect(
      respond({
        profile: 'background',
        system: '',
        messages: [{ role: 'user', text: 'check' }],
        tools: t,
      })[0],
    ).toMatchObject({
      type: 'tool-call',
      toolId: 'inventory.check',
    });
    const afterStock = respond({
      profile: 'background',
      system: '',
      tools: t,
      messages: [
        { role: 'user', text: 'check' },
        {
          role: 'assistant',
          text: '',
          toolCalls: [{ callId: 'a', toolId: 'inventory.check', input: {} }],
        },
        { role: 'tool', callId: 'a', toolId: 'inventory.check', output: { items: [flour] } },
      ],
    });
    expect(afterStock[0]).toMatchObject({
      toolId: 'supplier.quote',
      input: { sku: 'flour-25kg', qty: 40 },
    });
  });

  it('turns a spoken yes into a decision on the pending approval', () => {
    const id = '01a21314-6a8b-75cf-ae15-93e314674fc9';
    const events = respond({
      profile: 'voice',
      system: `Pending approval ${id}: Order 40 × Flour for 640 JOD (Ringing)`,
      tools: tools('approvals.decide'),
      messages: [{ role: 'user', text: 'Yes, go ahead' }],
    });
    expect(events[0]).toMatchObject({
      toolId: 'approvals.decide',
      input: { approvalId: id, decision: 'approve' },
    });
  });

  it('only calls tools it was given', () => {
    const events = respond({
      profile: 'chat',
      system: '',
      tools: [],
      messages: [{ role: 'user', text: 'how is stock?' }],
    });
    expect(events.every((e) => e.type === 'text-delta')).toBe(true);
  });
});
