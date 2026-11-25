import {
  AuthPort,
  defineAdapter,
  definePlugin,
  LlmPort,
  PushPort,
  QueuePort,
  RingPort,
} from '@friday/adapter-kit';
import { z } from 'zod';
import { FakeAuth } from './auth.js';
import { FakeLlm, type LlmScript } from './llm.js';
import { FakePush } from './push.js';
import { FakeQueue } from './queue.js';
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
  const auth = new FakeAuth();
  const queue = new FakeQueue();
  const plugin = definePlugin({
    id: 'fakes',
    version: '0.0.0',
    factories: [
      defineAdapter({ port: LlmPort, id: 'fake', configSchema: noConfig, create: () => llm }),
      defineAdapter({ port: PushPort, id: 'fake', configSchema: noConfig, create: () => push }),
      defineAdapter({ port: RingPort, id: 'fake', configSchema: noConfig, create: () => ring }),
      defineAdapter({ port: AuthPort, id: 'fake', configSchema: noConfig, create: () => auth }),
      defineAdapter({ port: QueuePort, id: 'fake', configSchema: noConfig, create: () => queue }),
    ],
  });
  /** System bindings that select every fake. */
  const bindings = {
    [LlmPort.id]: [{ adapterId: 'fake' }],
    [PushPort.id]: [{ adapterId: 'fake' }],
    [RingPort.id]: [{ adapterId: 'fake' }],
    [AuthPort.id]: [{ adapterId: 'fake' }],
    [QueuePort.id]: [{ adapterId: 'fake' }],
  };
  return { llm, push, ring, auth, queue, plugin, bindings };
}
