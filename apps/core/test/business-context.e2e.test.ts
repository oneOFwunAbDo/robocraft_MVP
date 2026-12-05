import type { LlmEvent, LlmRequest } from '@friday/adapter-kit';
import type { InventoryDto, MeDto, MessageDto } from '@friday/contracts';
import { callTool, say } from '@friday/test-kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from './harness.js';

/**
 * Friday must know the business from what the owner says, never from a built-in example.
 * Regression: a flower shop was told it ran low on flour, because the demo stock was a bakery's.
 */

function script(req: LlmRequest): readonly LlmEvent[] {
  const first = req.messages[0];
  const last = req.messages.at(-1);
  if (
    req.profile === 'background' &&
    first?.role === 'user' &&
    first.text.startsWith('Set up the stock list')
  ) {
    if (last?.role === 'tool') return say('I added red roses, tulips and wrapping paper.');
    return callTool('inventory.upsertItems', {
      items: [
        { name: 'Red roses', unit: 'bunch' },
        { name: 'Tulips', unit: 'bunch' },
        { name: 'Wrapping paper', unit: 'roll' },
      ],
    });
  }
  return say('Hello!');
}

describe('Friday knows the business from the owner, not from examples', () => {
  let h: Harness;
  let token: string;
  let me: MeDto;

  const chatOnce = async (text: string): Promise<LlmRequest> => {
    const ws = await h.connect('/ws', token);
    await ws.next((e) => e.type === 'ready');
    const before = h.fakes.llm.requests.length;
    ws.send({ type: 'message.send', threadId: me.defaultThreadId, clientMessageId: text, text });
    await ws.next((e) => e.type === 'message.done');
    ws.close();
    const req = h.fakes.llm.requests.slice(before).find((r) => r.profile === 'chat');
    if (!req) throw new Error('no chat request');
    return req;
  };

  beforeAll(async () => {
    h = await startHarness((req) => script(req));
    token = h.fakes.auth.issue({
      userId: 'u-rana',
      orgId: 'org-bloom',
      orgName: 'Bloom Studio',
      name: 'Rana',
    });
    me = await h.http<MeDto>(token, 'GET', '/me');
  });
  afterAll(async () => {
    await h?.close();
  });

  it('admits what it does not know, and has no example stock', async () => {
    const req = await chatOnce('Hi');
    expect(req.system).toContain('You do not know yet what this business does');
    expect(req.system).toMatch(/Stock list\n- Empty/);
    expect(req.system.toLowerCase()).not.toMatch(/\bflour\b|bakery|al-nour/);
    const stock = await h.http<InventoryDto>(token, 'GET', '/inventory');
    expect(stock.items).toEqual([]);
  });

  it("uses the owner's own description once they give it", async () => {
    await h.http(token, 'POST', '/onboarding/answers', {
      questionId: 'boss.business',
      value: 'A flower shop in Amman: bouquets, and decorations for weddings.',
    });
    const req = await chatOnce('What do you know about us?');
    expect(req.system).toContain(
      'What the business does: A flower shop in Amman: bouquets, and decorations for weddings.',
    );
    expect(req.system).not.toContain('You do not know yet what this business does');
  });

  it("turns the owner's stock answer into the stock list, and reports it in chat", async () => {
    await h.http(token, 'POST', '/onboarding/answers', {
      questionId: 'tour.stock',
      value: 'Red roses, tulips and wrapping paper',
    });
    await h.settle();
    const setup = h.fakes.llm.requests.find(
      (r) =>
        r.profile === 'background' &&
        r.messages[0]?.role === 'user' &&
        r.messages[0].text.includes('What the owner said: "Red roses, tulips and wrapping paper"'),
    );
    expect(setup).toBeDefined();
    const stock = await h.http<InventoryDto>(token, 'GET', '/inventory');
    expect(stock.items.map((i) => i.name)).toEqual(['Red roses', 'Tulips', 'Wrapping paper']);
    expect(stock.items.every((i) => i.onHand === 0 && i.unitCost === null)).toBe(true);
    const messages = await h.http<MessageDto[]>(
      token,
      'GET',
      `/threads/${me.defaultThreadId}/messages`,
    );
    expect(messages.map((m) => m.text).join('\n')).toContain('I added red roses');

    const req = await chatOnce('How is stock?');
    expect(req.system).toContain('3 items tracked: Red roses, Tulips, Wrapping paper.');
  });

  it('lets the owner edit the list and order directly', async () => {
    // An update that leaves the unit out keeps the unit the item already has.
    await h.http(token, 'POST', '/inventory/items', { items: [{ name: 'Tulips', onHand: 5 }] });
    const stock = await h.http<InventoryDto>(token, 'GET', '/inventory');
    expect(stock.items.find((i) => i.sku === 'tulips')).toMatchObject({ unit: 'bunch', onHand: 5 });
    const roses = stock.items.find((i) => i.sku === 'red-roses');
    if (!roses) throw new Error('no roses');
    await h.http(token, 'PATCH', `/inventory/items/${roses.id}`, {
      onHand: 2,
      reorderPoint: 10,
      targetLevel: 30,
      supplier: 'Petal Wholesale',
      unitCost: 9.5,
    });
    let after = await h.http<InventoryDto>(token, 'GET', '/inventory');
    expect(after.items.find((i) => i.sku === 'red-roses')).toMatchObject({ low: true, onHand: 2 });

    const order = await h.http<{ id: string; total: number; reference: string }>(
      token,
      'POST',
      '/inventory/orders',
      { sku: 'red-roses', qty: 28 },
    );
    expect(order.total).toBe(266);
    expect(order.reference).toMatch(/^PO-/);
    await h.http(token, 'POST', `/inventory/orders/${order.id}/receive`);
    after = await h.http<InventoryDto>(token, 'GET', '/inventory');
    expect(after.items.find((i) => i.sku === 'red-roses')).toMatchObject({
      onHand: 30,
      onOrder: 0,
      low: false,
    });
    expect(after.orders[0]?.state).toBe('Received');
  });
});
