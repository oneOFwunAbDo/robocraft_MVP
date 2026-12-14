import { describeLlmContract } from '@friday/test-kit';
import { describe, expect, it } from 'vitest';
import { DemoLlm, respond } from './index.js';

describeLlmContract('demo', () => ({ port: new DemoLlm(0) }));

const tools = (...ids: string[]) => ids.map((id) => ({ id, description: id, inputSchema: {} }));
const boxes = {
  sku: 'shipping-boxes',
  name: 'Shipping boxes',
  unit: 'packs',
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
        { role: 'tool', callId: 'a', toolId: 'inventory.check', output: { items: [boxes] } },
      ],
    });
    expect(afterStock[0]).toMatchObject({
      toolId: 'supplier.quote',
      input: { sku: 'shipping-boxes', qty: 40 },
    });
  });

  it('turns a spoken yes into a decision on the pending approval', () => {
    const id = '01a21314-6a8b-75cf-ae15-93e314674fc9';
    const events = respond({
      profile: 'voice',
      system: `Pending approval ${id}: Order 40 × Shipping boxes for 640 JOD (Ringing)`,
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

  it("sets up the stock list from the owner's own words, inventing nothing", () => {
    const events = respond({
      profile: 'background',
      system: '',
      tools: tools('inventory.upsertItems', 'inventory.check'),
      messages: [
        {
          role: 'user',
          text: 'Set up the stock list. …\n\nWhat the owner said: "Red roses, tulips and wrapping paper."',
        },
      ],
    });
    expect(events[0]).toMatchObject({
      toolId: 'inventory.upsertItems',
      input: { items: [{ name: 'Red roses' }, { name: 'tulips' }, { name: 'wrapping paper' }] },
    });
  });

  it('says the stock list is empty instead of calling it healthy', () => {
    const text = respond({
      profile: 'chat',
      system: '',
      tools: tools('inventory.check'),
      messages: [
        { role: 'user', text: 'how is stock?' },
        {
          role: 'assistant',
          text: '',
          toolCalls: [{ callId: 'a', toolId: 'inventory.check', input: {} }],
        },
        { role: 'tool', callId: 'a', toolId: 'inventory.check', output: { items: [] } },
      ],
    })
      .map((e) => (e.type === 'text-delta' ? e.text : ''))
      .join('');
    expect(text).toMatch(/stock list is empty/);
  });
});
