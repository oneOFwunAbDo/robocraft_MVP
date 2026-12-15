import type { LlmEvent, LlmRequest } from '@friday/adapter-kit';
import type { ApprovalDto, CallJoinDto, MeDto, OnboardingProgressDto } from '@friday/contracts';
import { callTool, say } from '@friday/test-kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness, TEST_STOCK } from './harness.js';

/**
 * Onboarding answers propose policy; only a tap in the app activates it (ADR-0008).
 * Then the active limit decides which orders run on their own, and the ladder handles missed calls.
 */

function qtyFrom(req: LlmRequest): number {
  const first = req.messages.find((m) => m.role === 'user');
  const match = first?.role === 'user' ? /(\d+) packs/.exec(first.text) : null;
  return Number(match?.[1] ?? 40);
}

function script(req: LlmRequest): readonly LlmEvent[] {
  const last = req.messages.at(-1);
  if (req.profile === 'background') {
    if (last?.role === 'tool') {
      if (last.toolId === 'supplier.placeOrder') return say('Done with the order step.');
      return say('Nothing else to do.');
    }
    if (last?.role === 'user' && last.text.startsWith('[Update]')) return say('Noted.');
    return callTool(
      'supplier.placeOrder',
      { sku: 'shipping-boxes', qty: qtyFrom(req) },
      `order-${qtyFrom(req)}`,
    );
  }
  if (req.profile === 'chat') {
    if (last?.role === 'tool') return say('Got it, Sami!');
    if (last?.role === 'user' && /call me sami/i.test(last.text))
      return callTool('profile.record', { questionId: 'boss.name', value: 'Sami' });
    if (last?.role === 'user' && /without asking/i.test(last.text))
      return callTool('policy.propose', { changes: [{ tier: 'T1_MESSAGE', mode: 'AUTO_NOTIFY' }] });
  }
  if (req.profile === 'voice') {
    if (last?.role === 'tool') return say('Okay, I will not order it.');
    if (last?.role === 'user' && /no/i.test(last.text)) {
      const context = [req.system, ...req.messages.map((m) => ('text' in m ? m.text : ''))].join(
        '\n',
      );
      const id = /Pending approval ([0-9a-f-]{36})/.exec(context)?.[1] ?? '';
      return callTool('approvals.decide', { approvalId: id, decision: 'reject' });
    }
  }
  return say('Hi!');
}

describe('onboarding, policy and the ladder', () => {
  let h: Harness;
  let token: string;
  let me: MeDto;

  beforeAll(async () => {
    h = await startHarness((req) => script(req));
    token = h.fakes.auth.issue({
      userId: 'u1',
      orgId: 'org-2',
      orgName: 'Corner Shop',
      name: 'Sami',
    });
    me = await h.http<MeDto>(token, 'GET', '/me');
    await h.http(token, 'POST', '/inventory/items', { items: TEST_STOCK });
  });
  afterAll(async () => {
    await h?.close();
  });

  it('starts with the first chapter', async () => {
    const p = await h.http<OnboardingProgressDto>(token, 'GET', '/onboarding');
    expect(p.state).toBe('NotStarted');
    expect(p.next.length).toBeGreaterThan(0);
    expect(p.chapters[0]?.id).toBe('boss');
  });

  it('saves card answers and rejects invalid ones', async () => {
    const p = await h.http<OnboardingProgressDto>(token, 'POST', '/onboarding/answers', {
      questionId: 'boss.humor',
      value: 'full',
    });
    expect(p.humorLevel).toBe('full');
    expect(p.state).toBe('InProgress');
    await expect(
      h.http(token, 'POST', '/onboarding/answers', {
        questionId: 'boss.language',
        value: 'klingon',
      }),
    ).rejects.toThrow(/400/);
  });

  it('records answers given in chat through the profile tool', async () => {
    const chat = await h.connect('/ws', token);
    await chat.next((e) => e.type === 'ready');
    chat.send({
      type: 'message.send',
      threadId: me.defaultThreadId,
      clientMessageId: 'x',
      text: 'Call me Sami',
    });
    await chat.next((e) => e.type === 'message.done');
    const p = await h.http<OnboardingProgressDto>(token, 'GET', '/onboarding');
    expect(p.next).not.toContain('boss.name');
    chat.close();
  });

  it('proposes a rule change the owner asks for in chat, which waits for a tap', async () => {
    const chat = await h.connect('/ws', token);
    await chat.next((e) => e.type === 'ready');
    chat.send({
      type: 'message.send',
      threadId: me.defaultThreadId,
      clientMessageId: 'rule',
      text: 'Send my messages without asking me first',
    });
    await chat.next((e) => e.type === 'message.done');
    chat.close();
    const rules = await h.http<{ riskTier: string; mode: string; state: string; source: string }[]>(
      token,
      'GET',
      '/policy/rules',
    );
    expect(rules).toContainEqual(
      expect.objectContaining({
        riskTier: 'T1_MESSAGE',
        mode: 'AUTO_NOTIFY',
        state: 'Proposed',
        source: 'conversation',
      }),
    );
    // Background runs, whose text can come from customers, never get the tool.
    const background = h.fakes.llm.requests.filter((r) => r.profile === 'background');
    for (const r of background)
      expect(r.tools.map((t) => t.id)).not.toContain('policy.propose');
  });

  it('proposes a spend limit, and only the app activates it', async () => {
    const p = await h.http<OnboardingProgressDto>(token, 'POST', '/onboarding/answers', {
      questionId: 'money.autoSpendLimit',
      value: 300,
    });
    const rule = p.proposedRules.find((r) => r.riskTier === 'T2_FINANCIAL');
    expect(rule).toMatchObject({
      riskTier: 'T2_FINANCIAL',
      mode: 'ASK_ABOVE_LIMIT',
      spendLimit: 300,
      currency: 'JOD',
    });
    if (!rule) return;

    // While it's only proposed, even a small order still asks (T2 default: always ask).
    await h.http(token, 'POST', '/autonomy/review', { goal: 'Order 5 packs of boxes.' });
    await h.settle();
    expect(await h.http<ApprovalDto[]>(token, 'GET', '/approvals')).toHaveLength(1);

    await h.http(token, 'POST', `/policy/rules/${rule.id}/confirm`);
    const rules = await h.http<{ id: string; state: string }[]>(token, 'GET', '/policy/rules');
    expect(rules.find((r) => r.id === rule.id)?.state).toBe('Active');
  });

  it('runs orders under the active limit without asking', async () => {
    await h.http(token, 'POST', '/autonomy/review', { goal: 'Order 10 packs of boxes.' });
    await h.settle();
    const done = await h.prisma.client.toolCall.findFirst({ where: { callId: 'order-10' } });
    expect(done?.state).toBe('Succeeded');
    expect(await h.http<ApprovalDto[]>(token, 'GET', '/approvals')).toHaveLength(1);
  });

  it('tells the owner in chat when a ring is missed, and a spoken no rejects', async () => {
    // Clear the earlier approval on screen.
    const [old] = await h.http<ApprovalDto[]>(token, 'GET', '/approvals');
    await h.http(token, 'POST', `/approvals/${old?.id}/decision`, { decision: 'reject' });

    await h.http(token, 'POST', '/autonomy/review', { goal: 'Order 40 packs of boxes.' });
    await h.settle();
    const [approval] = await h.http<ApprovalDto[]>(token, 'GET', '/approvals');
    expect(approval?.amount).toBe(640);

    await h.fakes.queue.advance(60_000); // → ring
    const first = h.fakes.ring.rings.at(-1)?.callSessionId ?? '';
    await h.fakes.queue.advance(30_000); // → ring timeout → missed
    await h.settle();
    const call = await h.prisma.client.callSession.findUnique({ where: { id: first } });
    expect(call?.state).toBe('Missed');
    const notices = await h.prisma.client.message.findMany({ where: { role: 'notice' } });
    expect(notices.some((m) => m.text.includes('I tried to call you'))).toBe(true);

    // The owner calls Friday back and says no.
    const join = await h.http<CallJoinDto>(token, 'POST', '/calls');
    expect(join.mode).toBe('browser');
    const brain = await h.connect('/brain', token);
    brain.send({ type: 'brain.open', version: 1, callSessionId: join.callSessionId });
    await brain.next(
      (e: { type: string; turnId?: string }) => e.type === 'brain.done' && e.turnId === 'greeting',
    );
    brain.send({ type: 'brain.turn', turnId: 't1', text: 'No, do not order it', lang: 'en' });
    await brain.next(
      (e: { type: string; turnId?: string }) => e.type === 'brain.done' && e.turnId === 't1',
    );
    brain.close();
    await h.settle();
    const after = await h.http<ApprovalDto>(token, 'GET', `/approvals/${approval?.id}`);
    expect(after.state).toBe('Rejected');
    const order = await h.prisma.client.toolCall.findFirst({ where: { callId: 'order-40' } });
    expect(order?.state).toBe('Rejected');
  });
});
