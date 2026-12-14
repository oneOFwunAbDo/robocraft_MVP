import {
  defineAdapter,
  definePlugin,
  type LlmEvent,
  type LlmMessage,
  LlmPort,
  type LlmRequest,
} from '@friday/adapter-kit';
import { z } from 'zod';

/**
 * An offline, rule-based stand-in for a real model, for demos without an API key and for
 * deterministic browser tests. It plays the demo story: set up the stock list from the owner's
 * words → check stock → quote → order (which the policy gate pauses) → greet on the call →
 * record a spoken yes or no → confirm.
 * It only calls tools the request offers, so the policy gate and approvals run for real.
 * Never bind it in production: it understands a few phrases, not language.
 */

interface Item {
  sku: string;
  name: string;
  unit: string;
  stock: number;
  onOrder: number;
  reorderPoint: number;
  target: number;
  low: boolean;
}

const YES =
  /\b(yes|yeah|yep|sure|ok(ay)?|go ahead|do it|approve|confirm)\b|نعم|اه|أكيد|ماشي|يلا|موافق/i;
const NO = /\b(no|nope|don'?t|cancel|reject|stop)\b|لا|بلاش|ما بدي/i;

let seq = 0;
const callId = () => `demo_${Date.now().toString(36)}_${++seq}`;

function words(text: string): LlmEvent[] {
  return text.split(/(?<=\s)/).map((w) => ({ type: 'text-delta', text: w }));
}
const say = (text: string): LlmEvent[] => words(text);
const use = (toolId: string, input: unknown): LlmEvent[] => [
  { type: 'tool-call', callId: callId(), toolId, input },
];

/** The input a tool call was made with, found by its call id. */
function inputOf(messages: readonly LlmMessage[], id: string): Record<string, unknown> {
  for (const m of messages) {
    if (m.role !== 'assistant') continue;
    const c = m.toolCalls?.find((x) => x.callId === id);
    if (c) return (c.input ?? {}) as Record<string, unknown>;
  }
  return {};
}

function pendingApproval(system: string): { id: string; summary: string } | null {
  const m = /Pending approval ([0-9a-f-]{36}): (.+?) \((\w+)\)/.exec(system);
  return m?.[1] && m[2] ? { id: m[1], summary: m[2] } : null;
}

function lastInventory(messages: readonly LlmMessage[]): Item[] | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role === 'tool' && m.toolId === 'inventory.check')
      return ((m.output as { items?: Item[] }).items ?? null) as Item[] | null;
  }
  return null;
}

const toOrder = (i: Item) => Math.max(1, i.target - i.stock - i.onOrder);

export function respond(req: LlmRequest): LlmEvent[] {
  const has = (id: string) => req.tools.some((t) => t.id === id);
  const last = req.messages.at(-1);
  const background = req.profile === 'background';

  if (last?.role === 'tool') {
    const out = (last.output ?? {}) as Record<string, unknown>;
    switch (last.toolId) {
      case 'inventory.check': {
        const items = (out.items as Item[] | undefined) ?? [];
        if (items.length === 0)
          return say(
            "Your stock list is empty, so I can't tell what's running low yet. Tell me what you keep in stock, or add items on the Stock screen.",
          );
        const low = items.filter((i) => i.low);
        const first = low[0];
        if (!first) return say('Stock looks healthy. Nothing needs ordering today.');
        if (background && has('supplier.quote'))
          return use('supplier.quote', { sku: first.sku, qty: toOrder(first) });
        const list = low
          .map((i) => `${i.name} (${i.stock} ${i.unit}, reorder at ${i.reorderPoint})`)
          .join(', ');
        return say(
          `Running low on: ${list}. Want me to order ${toOrder(first)} ${first.unit} of ${first.name}?`,
        );
      }
      case 'supplier.quote': {
        const input = inputOf(req.messages, last.callId);
        if (has('supplier.placeOrder')) return use('supplier.placeOrder', input);
        return say(
          `That would be ${String(out.total)} ${String(out.currency)} from ${String(out.supplier)}.`,
        );
      }
      case 'supplier.placeOrder':
        if (out.status === 'awaiting_approval')
          return say(`I need the owner's OK first: ${String(out.summary)}. I've asked.`);
        if (out.error) return say(`The order didn't go through: ${String(out.error)}`);
        return say(
          `Ordered. ${String(out.qty ?? '')} on the way from ${String(out.supplier ?? 'the supplier')}, arriving ${String(out.eta ?? 'soon')}.`,
        );
      case 'approvals.decide': {
        const state = out.state;
        if (state === 'Confirming')
          return say('Great. Please tap Confirm on your screen and I will place it.');
        if (state === 'Approved') return say("Done. I'm on it.");
        if (state === 'Rejected') return say("Okay, I won't do it.");
        return say(String(out.instruction ?? 'Noted.'));
      }
      case 'profile.record':
        return say('Got it, thanks! I wrote that down.');
      case 'inventory.upsertItems': {
        const saved = (out.saved as { name: string }[] | undefined) ?? [];
        return say(
          `I added ${saved.map((i) => i.name).join(', ')} to your stock list. Set counts and reorder levels on the Stock screen, or just tell me.`,
        );
      }
      default:
        return say('Done.');
    }
  }

  const text = last?.role === 'user' ? last.text : '';
  const approval = pendingApproval(req.system);

  if (text.startsWith('[Update]')) {
    if (/just answered your call/.test(text)) {
      const reason = /Reason: (.+)/.exec(req.system)?.[1]?.replace(/^You need to approve: /, '');
      const name = /^\[Update\] (.+?) just answered/.exec(text)?.[1] ?? 'there';
      return say(
        reason
          ? `Hi ${name}, it's Friday. I need your OK on something: ${reason}. Shall I go ahead?`
          : `Hi ${name}, it's Friday. Do you have a minute?`,
      );
    }
    if (/approved .* and it is done/.test(text)) {
      const what = /approved "(.+?)"/.exec(text)?.[1] ?? 'it';
      return say(`Good news: ${what} is done.`);
    }
    if (/said no to/.test(text)) return say('Okay, I cancelled it. Nothing was spent.');
    if (/called Friday/.test(text)) {
      return say(
        approval
          ? `Hi! Friday here. I'm waiting on your OK for: ${approval.summary}. Yes or no?`
          : "Hi! Friday here. What's up?",
      );
    }
    return say('Noted.');
  }

  if (approval && has('approvals.decide')) {
    if (NO.test(text))
      return use('approvals.decide', { approvalId: approval.id, decision: 'reject' });
    if (YES.test(text))
      return use('approvals.decide', { approvalId: approval.id, decision: 'approve' });
  }

  const name = /(?:call me|my name is|i'?m|اسمي)\s+([\p{L}' -]{2,40})/iu.exec(text)?.[1]?.trim();
  if (name && has('profile.record'))
    return use('profile.record', { questionId: 'boss.name', value: name });

  const listed = /^Set up the stock list[\s\S]*What the owner said: "([\s\S]+)"\s*$/.exec(
    text,
  )?.[1];
  if (background && listed && has('inventory.upsertItems')) {
    const names = listed
      .split(/,|،|;|\n|\band\b|\bو/i)
      .map((n) => n.trim().replace(/\.$/, ''))
      .filter((n) => n.length > 1)
      .slice(0, 20);
    if (names.length)
      return use('inventory.upsertItems', { items: names.map((name) => ({ name })) });
  }
  if (background && has('inventory.check')) return use('inventory.check', {});
  if (/stock|inventory|running low|مخزون|بضاعة/i.test(text) && has('inventory.check'))
    return use('inventory.check', {});
  if (/\border\b|اطلب/i.test(text) && YES.test(text) && has('supplier.placeOrder')) {
    const low = lastInventory(req.messages)?.find((i) => i.low);
    if (low) return use('supplier.placeOrder', { sku: low.sku, qty: toOrder(low) });
  }
  if (req.profile === 'voice')
    return say("I'm in offline demo mode, so I only understand a few things: stock, yes and no.");
  return say(
    "Hi! I'm Friday, running in offline demo mode. Ask me about stock, or run the daily check in Settings.",
  );
}

export class DemoLlm implements LlmPort {
  constructor(private readonly delayMs: number) {}

  async *stream(request: LlmRequest): AsyncIterable<LlmEvent> {
    const abort = () => {
      const e = new Error('The LLM stream was aborted');
      e.name = 'AbortError';
      return e;
    };
    if (request.signal?.aborted) throw abort();
    const events = respond(request);
    for (const e of events) {
      if (this.delayMs > 0) await new Promise((r) => setTimeout(r, this.delayMs));
      if (request.signal?.aborted) throw abort();
      yield e;
    }
    yield {
      type: 'finish',
      reason: events.some((e) => e.type === 'tool-call') ? 'tool-calls' : 'stop',
    };
  }
}

export default definePlugin({
  id: 'llm-demo',
  version: '0.1.0',
  factories: [
    defineAdapter({
      port: LlmPort,
      id: 'demo',
      configSchema: z.object({
        /** Pause between streamed words, so replies look typed. */
        delayMs: z.coerce.number().int().min(0).max(500).default(25),
        allowInProduction: z.literal(false).default(false),
      }),
      create: (cfg) => {
        if (process.env.NODE_ENV === 'production')
          throw new Error('llm-demo is for demos and tests. Bind LlmPort to a real model.');
        return new DemoLlm(cfg.delayMs);
      },
    }),
  ],
});
