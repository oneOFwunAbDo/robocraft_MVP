import { AdapterRegistry, AdapterResolver, LlmPort, staticConfigSource } from '@friday/adapter-kit';
import { describe, expect, it } from 'vitest';
import { describeLlmContract } from './contracts/llm.js';
import { describePushContract } from './contracts/push.js';
import { describeRingContract } from './contracts/ring.js';
import { callTool, FakeLlm, say } from './fakes/llm.js';
import { createFakes } from './fakes/plugin.js';
import { FakePush } from './fakes/push.js';
import { FakeRing } from './fakes/ring.js';

// The fakes are held to the same contracts as real adapters.
describeLlmContract('fake', () => ({ port: new FakeLlm([say('Hello!')]) }));
describePushContract('fake', () => {
  const port = new FakePush();
  port.invalidTokens.add('dead');
  return { port, validToken: 'alive', invalidToken: 'dead' };
});
describeRingContract('fake', () => {
  const port = new FakeRing();
  port.unreachable.add('m-off');
  return { port, reachableMemberId: 'm-on', unreachableMemberId: 'm-off' };
});

describe('createFakes', () => {
  it('plugs into the real resolver, and plays back scripted steps', async () => {
    const fakes = createFakes({
      llmScript: [callTool('supplier.placeOrder', { sku: 'flour', qty: 20 }), say('Done.')],
    });
    const resolver = new AdapterResolver({
      registry: new AdapterRegistry().use(fakes.plugin),
      config: staticConfigSource({ system: fakes.bindings }),
    });
    const llm = await resolver.resolve(LlmPort);
    const base = { profile: 'chat' as const, system: '', tools: [] };

    const step1 = [];
    for await (const e of llm.stream({
      ...base,
      messages: [{ role: 'user', text: 'Order flour' }],
    }))
      step1.push(e);
    expect(step1.map((e) => e.type)).toEqual(['tool-call', 'finish']);
    expect(step1.at(-1)).toMatchObject({ reason: 'tool-calls' });

    const step2 = [];
    for await (const e of llm.stream({ ...base, messages: [] })) step2.push(e);
    expect(step2).toEqual([
      { type: 'text-delta', text: 'Done.' },
      { type: 'finish', reason: 'stop' },
    ]);
    expect(fakes.llm.requests).toHaveLength(2);
  });
});

describe('FakeQueue', () => {
  it('runs delayed jobs only when the clock reaches them, and honours singleton keys', async () => {
    const { FakeQueue } = await import('./fakes/queue.js');
    const q = new FakeQueue();
    const seen: string[] = [];
    await q.work<{ n: string }>('q', async (job) => {
      seen.push(job.data.n);
    });
    await q.send('q', { n: 'now' });
    await q.send('q', { n: 'later' }, { delaySeconds: 30, singletonKey: 'k' });
    expect(await q.send('q', { n: 'dupe' }, { singletonKey: 'k' })).toBeNull();
    await q.runDue();
    expect(seen).toEqual(['now']);
    await q.advance(30_000);
    expect(seen).toEqual(['now', 'later']);
  });
});
