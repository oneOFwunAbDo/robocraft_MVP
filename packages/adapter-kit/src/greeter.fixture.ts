// A tiny port used only by this package's tests.
import { z } from 'zod';
import { defineAdapter } from './adapter.js';
import { AdapterError } from './errors.js';
import { definePort } from './port.js';
import { secret } from './secret.js';

export interface Greeter {
  greet(name: string): Promise<string>;
  id(): string;
}
export const Greeter = definePort<Greeter>('greeter');

export const greeterConfig = z.object({
  apiKey: secret(),
  greeting: z.string().default('Hello'),
  failTimes: z.coerce.number().int().nonnegative().default(0),
  retryable: z.boolean().default(true),
});

export const created: string[] = [];
export const disposed: string[] = [];

export const makeGreeterFactory = (id: string) =>
  defineAdapter({
    port: Greeter,
    id,
    configSchema: greeterConfig,
    create(cfg, ctx) {
      created.push(`${id}:${ctx.tenantId ?? 'system'}`);
      let failures = 0;
      return {
        async greet(name: string) {
          if (failures < cfg.failTimes) {
            failures++;
            throw new AdapterError(`${id} failed`, { retryable: cfg.retryable });
          }
          return `${cfg.greeting}, ${name} (from ${id})`;
        },
        id: () => id,
      };
    },
    async healthCheck() {
      return { status: 'up', latencyMs: 1 };
    },
    dispose() {
      disposed.push(id);
    },
  });
