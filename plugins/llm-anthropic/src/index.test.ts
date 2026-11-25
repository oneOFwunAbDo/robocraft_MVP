import { describeLlmContract } from '@friday/test-kit';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { AnthropicLlm, configSchema, fromToolName, toModelMessages, toToolName } from './index.js';

type Part = Parameters<typeof simulateReadableStream>[0]['chunks'][number];

const usage = {
  inputTokens: { total: 12, noCache: 12, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

function mock(chunks: Part[]) {
  const model = new MockLanguageModelV4({
    doStream: async () => ({ stream: simulateReadableStream({ chunks }) as never }),
  });
  const ids: string[] = [];
  const llm = new AnthropicLlm(configSchema.parse({ apiKey: 'k' }), (id) => {
    ids.push(id);
    return model;
  });
  return { llm, model, ids };
}

const textReply: Part[] = [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: 'Hello ' },
  { type: 'text-delta', id: 't', delta: 'there.' },
  { type: 'text-end', id: 't' },
  { type: 'finish', usage, finishReason: { unified: 'stop', raw: 'end_turn' } },
];

describeLlmContract('anthropic (mock model)', () => ({ port: mock(textReply).llm }));

async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

describe('AnthropicLlm', () => {
  it('picks the model per profile and maps usage', async () => {
    const { llm, ids } = mock(textReply);
    const events = await collect(
      llm.stream({
        profile: 'voice',
        system: 's',
        messages: [{ role: 'user', text: 'hi' }],
        tools: [],
      }),
    );
    expect(ids).toEqual(['claude-haiku-5-5']);
    expect(events.at(-1)).toEqual({
      type: 'finish',
      reason: 'stop',
      usage: { inputTokens: 12, outputTokens: 5 },
    });
  });

  it('declares tools with safe names, maps calls back, and asks for prompt caching', async () => {
    const { llm, model } = mock([
      { type: 'stream-start', warnings: [] },
      {
        type: 'tool-call',
        toolCallId: 'c1',
        toolName: 'supplier__placeOrder',
        input: '{"sku":"flour","qty":40}',
      },
      { type: 'finish', usage, finishReason: { unified: 'tool-calls', raw: 'tool_use' } },
    ]);
    const events = await collect(
      llm.stream({
        profile: 'background',
        system: 'sys',
        messages: [{ role: 'user', text: 'order flour' }],
        tools: [
          {
            id: 'supplier.placeOrder',
            description: 'Place an order',
            inputSchema: {
              type: 'object',
              properties: { sku: { type: 'string' }, qty: { type: 'number' } },
            },
          },
        ],
      }),
    );
    expect(events).toContainEqual({
      type: 'tool-call',
      callId: 'c1',
      toolId: 'supplier.placeOrder',
      input: { sku: 'flour', qty: 40 },
    });
    expect(events.at(-1)).toMatchObject({ type: 'finish', reason: 'tool-calls' });
    const call = model.doStreamCalls[0];
    expect(call?.tools?.map((t) => t.name)).toEqual(['supplier__placeOrder']);
    expect(call?.providerOptions?.anthropic).toMatchObject({
      cacheControl: { type: 'ephemeral' },
      effort: 'medium',
    });
  });

  it('converts history with tool calls and grouped results', () => {
    const msgs = toModelMessages([
      { role: 'user', text: 'check stock' },
      {
        role: 'assistant',
        text: '',
        toolCalls: [
          { callId: 'a', toolId: 'inventory.check', input: {} },
          { callId: 'b', toolId: 'supplier.quote', input: { sku: 'flour' } },
        ],
      },
      { role: 'tool', callId: 'a', toolId: 'inventory.check', output: { flour: 4 } },
      { role: 'tool', callId: 'b', toolId: 'supplier.quote', output: { total: 640 } },
    ]);
    expect(msgs).toHaveLength(3);
    expect(msgs[1]).toMatchObject({
      role: 'assistant',
      content: [{ type: 'tool-call', toolName: 'inventory__check' }, {}],
    });
    expect(msgs[2]).toMatchObject({
      role: 'tool',
      content: [{ toolCallId: 'a' }, { toolCallId: 'b' }],
    });
  });

  it('round-trips tool names', () => {
    expect(fromToolName(toToolName('profile.record'))).toBe('profile.record');
  });

  it('surfaces provider errors as AdapterErrors', async () => {
    const model = new MockLanguageModelV4({
      doStream: async () => {
        throw new Error('boom');
      },
    });
    const llm = new AnthropicLlm(configSchema.parse({ apiKey: 'k' }), () => model);
    await expect(
      collect(
        llm.stream({
          profile: 'chat',
          system: 's',
          messages: [{ role: 'user', text: 'x' }],
          tools: [],
        }),
      ),
    ).rejects.toMatchObject({ name: 'AdapterError' });
  });
});
