import { defineAdapter, definePlugin, LlmPort, PushPort, RingPort } from '@friday/adapter-kit';
import { z } from 'zod';
import { FakeLlm, type LlmScript } from './llm.js';
import { FakePush } from './push.js';
import { FakeRing } from './ring.js';

const noConfig = z.object({}).strict();

/**
 * One fake per port, plus a plugin that registers them under adapter id "fake".
 * Tests keep the returned instances to script and inspect them.
 */
export function createFakes(options: { llmScript?: LlmScript } = {}) {
  const llm = new FakeLlm(options.llmScript);
  const push = new FakePush();
  const ring = new FakeRing();
  const plugin = definePlugin({
    id: 'fakes',
    version: '0.0.0',
    factories: [
      defineAdapter({ port: LlmPort, id: 'fake', configSchema: noConfig, create: () => llm }),
      defineAdapter({ port: PushPort, id: 'fake', configSchema: noConfig, create: () => push }),
      defineAdapter({ port: RingPort, id: 'fake', configSchema: noConfig, create: () => ring }),
    ],
  });
  /** System bindings that select every fake. */
  const bindings = {
    [LlmPort.id]: [{ adapterId: 'fake' }],
    [PushPort.id]: [{ adapterId: 'fake' }],
    [RingPort.id]: [{ adapterId: 'fake' }],
  };
  return { llm, push, ring, plugin, bindings };
}
