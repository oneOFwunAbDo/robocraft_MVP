import type { LlmEvent, LlmPort, LlmRequest } from '@friday/adapter-kit';
import { describe, expect, it } from 'vitest';

export interface LlmContractSetup {
  readonly port: LlmPort;
}

const request = (overrides: Partial<LlmRequest> = {}): LlmRequest => ({
  profile: 'chat',
  system: 'You are a test. Reply with one short sentence.',
  messages: [{ role: 'user', text: 'Say hello.' }],
  tools: [],
  ...overrides,
});

async function collect(stream: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const events: LlmEvent[] = [];
  for await (const e of stream) events.push(e);
  return events;
}

/** Every LlmPort adapter must pass this (adapters.md §6). */
export function describeLlmContract(
  name: string,
  setup: () => Promise<LlmContractSetup> | LlmContractSetup,
): void {
  describe(`LlmPort contract: ${name}`, () => {
    it('streams text and ends with exactly one finish event', async () => {
      const { port } = await setup();
      const events = await collect(port.stream(request()));
      expect(events.filter((e) => e.type === 'finish')).toHaveLength(1);
      expect(events.at(-1)?.type).toBe('finish');
      expect(events.some((e) => e.type === 'text-delta' && e.text.length > 0)).toBe(true);
    });

    it('stops with an AbortError when the signal is aborted', async () => {
      const { port } = await setup();
      const controller = new AbortController();
      controller.abort();
      await expect(
        collect(port.stream(request({ signal: controller.signal }))),
      ).rejects.toMatchObject({
        name: 'AbortError',
      });
    });
  });
}
