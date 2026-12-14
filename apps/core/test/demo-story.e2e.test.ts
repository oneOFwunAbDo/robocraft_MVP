import type { LlmEvent, LlmRequest } from '@friday/adapter-kit';
import type { ApprovalDto, CallJoinDto, InventoryDto, MeDto, MessageDto } from '@friday/contracts';
import { callTool, say } from '@friday/test-kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, type Harness, startHarness, TEST_STOCK } from './harness.js';

/**
 * The MVP demo story, end to end on a real database:
 * the daily check finds an item low → Friday wants to order 640 JOD → it asks → the ladder rings
 * the owner → the owner says yes on the call → confirms on screen → the order is placed.
 */

const state = { approvalId: '' };

function lastMessage(req: LlmRequest) {
  return req.messages.at(-1);
}

function script(req: LlmRequest): readonly LlmEvent[] {
  const last = lastMessage(req);
  if (req.profile === 'background') {
    if (last?.role === 'tool') {
      if (last.toolId === 'inventory.check')
        return callTool('supplier.quote', { sku: 'shipping-boxes', qty: 40 });
      if (last.toolId === 'supplier.quote')
        return callTool('supplier.placeOrder', { sku: 'shipping-boxes', qty: 40 });
      return say('Boxes are low, so I asked the owner to approve an order.');
    }
    if (last?.role === 'user' && last.text.startsWith('[Update]'))
      return say('The boxes are ordered.');
    return callTool('inventory.check', {});
  }
  if (req.profile === 'voice') {
    if (last?.role === 'tool') return say('Thanks! Please tap Confirm on your screen.');
    if (last?.role === 'user' && last.text.includes('just answered'))
      return say('Hi Sami! Boxes are low. May I order 40 packs for 640 JOD?');
    if (last?.role === 'user' && /yes/i.test(last.text))
      return callTool('approvals.decide', { approvalId: state.approvalId, decision: 'approve' });
    return say('Okay.');
  }
  return say('Hello Sami, how can I help?');
}

describe('demo story', () => {
  let h: Harness;
  let token: string;
  let chat: Client;
  let me: MeDto;

  beforeAll(async () => {
    h = await startHarness((req) => script(req));
    token = h.fakes.auth.issue({
      userId: 'user-sami',
      orgId: 'org-sami',
      orgName: 'Sami Trading',
      name: 'Sami',
    });
  });
  afterAll(async () => {
    chat?.close();
    await h?.close();
  });

  it('provisions the owner on first sign-in', async () => {
    me = await h.http<MeDto>(token, 'GET', '/me');
    expect(me.member.role).toBe('owner');
    expect(me.tenant.name).toBe('Sami Trading');
    expect(me.tenant.currency).toBe('JOD');
    await h.http(token, 'POST', '/me/devices', { platform: 'android', pushToken: 'fcm-sami' });
    await h.http(token, 'POST', '/inventory/items', { items: TEST_STOCK });
  });

  it('chats over the socket with streamed replies', async () => {
    chat = await h.connect('/ws', token);
    await chat.next((e) => e.type === 'ready');
    chat.send({
      type: 'message.send',
      threadId: me.defaultThreadId,
      clientMessageId: 'c1',
      text: 'Hi Friday',
    });
    await chat.next((e) => e.type === 'message.done');
    const deltas = chat.events.filter((e) => (e as { type: string }).type === 'message.delta');
    expect(deltas.length).toBeGreaterThan(0);
    const messages = await h.http<MessageDto[]>(
      token,
      'GET',
      `/threads/${me.defaultThreadId}/messages`,
    );
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('runs the business review and asks before spending 640 JOD', async () => {
    await h.http(token, 'POST', '/autonomy/review', {});
    await h.settle();
    const [approval] = await h.http<ApprovalDto[]>(token, 'GET', '/approvals');
    expect(approval).toBeDefined();
    if (!approval) return;
    state.approvalId = approval.id;
    expect(approval.amount).toBe(640);
    expect(approval.riskTier).toBe('T2_FINANCIAL');
    expect(approval.state).toBe('Notified');
    expect(approval.summary).toContain('640');
    // In-app first, then a push to the phone.
    await chat.next((e) => e.type === 'approval.requested');
    expect(h.fakes.push.sent.map((s) => s.deviceToken)).toContain('fcm-sami');
    // Nothing was ordered yet.
    const placed = await h.prisma.client.toolCall.findFirst({
      where: { toolId: 'supplier.placeOrder' },
    });
    expect(placed?.state).toBe('WaitingApproval');
  });

  it('rings the owner when the money approval is not answered', async () => {
    await h.fakes.queue.advance(60_000);
    await h.settle();
    expect(h.fakes.ring.rings).toHaveLength(1);
    const incoming = await chat.next((e) => e.type === 'call.incoming');
    expect(incoming.type === 'call.incoming' && incoming.approvalId).toBe(state.approvalId);
    const approval = await h.http<ApprovalDto>(token, 'GET', `/approvals/${state.approvalId}`);
    expect(approval.state).toBe('Ringing');
  });

  it('takes a spoken yes, then waits for the on-screen confirm', async () => {
    const callSessionId = h.fakes.ring.rings[0]?.callSessionId ?? '';
    const join = await h.http<CallJoinDto>(token, 'POST', `/calls/${callSessionId}/answer`);
    expect(join.mode).toBe('browser'); // no MediaPort bound: the browser does speech itself

    const brain = await h.connect('/brain', token);
    brain.send({ type: 'brain.open', version: 1, callSessionId });
    await brain.next(
      (e: { type: string; turnId?: string }) => e.type === 'brain.done' && e.turnId === 'greeting',
    );
    const greeting = brain.events
      .filter((e) => (e as { type: string }).type === 'brain.delta')
      .map((e) => (e as { text: string }).text)
      .join('');
    expect(greeting).toContain('640');

    brain.send({ type: 'brain.turn', turnId: 't1', text: 'Yes, go ahead', lang: 'en' });
    await brain.next(
      (e: { type: string; turnId?: string }) => e.type === 'brain.done' && e.turnId === 't1',
    );
    const confirm = await chat.next((e) => e.type === 'approval.confirm');
    expect(confirm.type === 'approval.confirm' && confirm.approval.needsConfirmation).toBe(true);
    const approval = await h.http<ApprovalDto>(token, 'GET', `/approvals/${state.approvalId}`);
    expect(approval.state).toBe('Confirming');
    // A spoken yes alone never spends money.
    const placed = await h.prisma.client.toolCall.findFirst({
      where: { toolId: 'supplier.placeOrder' },
    });
    expect(placed?.state).toBe('WaitingApproval');
    brain.close();
  });

  it('places the order after the tap, and tells the owner', async () => {
    const approved = await h.http<ApprovalDto>(
      token,
      'POST',
      `/approvals/${state.approvalId}/confirm`,
      {},
    );
    expect(approved.state).toBe('Approved');
    await h.settle();
    const placed = await h.prisma.client.toolCall.findFirst({
      where: { toolId: 'supplier.placeOrder' },
    });
    expect(placed?.state).toBe('Succeeded');
    expect(placed?.output).toMatchObject({ sku: 'shipping-boxes', qty: 40, total: 640 });
    const stock = await h.http<InventoryDto>(token, 'GET', '/inventory');
    expect(stock.orders).toHaveLength(1);
    expect(stock.orders[0]).toMatchObject({ state: 'Placed', supplier: 'Acme Supplies' });
    expect(stock.items.find((i) => i.sku === 'shipping-boxes')).toMatchObject({
      onOrder: 40,
      low: false,
    });
    const update = h.fakes.llm.requests
      .filter((r) => r.profile === 'background')
      .flatMap((r) => r.messages)
      .find((m) => m.role === 'user' && m.text.includes('approved'));
    expect(update).toBeDefined();
    const audit = await h.http<{ action: string }[]>(token, 'GET', '/audit');
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(['approval.requested', 'approval.confirming', 'call.ringing']),
    );
  });
});
