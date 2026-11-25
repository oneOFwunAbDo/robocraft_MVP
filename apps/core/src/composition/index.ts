import type { BindingInput } from '@friday/adapter-kit';
import authDev from '@friday/plugin-auth-dev';
import llmAnthropic from '@friday/plugin-llm-anthropic';
import queuePgboss from '@friday/plugin-queue-pgboss';
import supplierDemo from '@friday/plugin-supplier-demo';
import type { Composition } from '../platform/adapters.js';
import type { AppConfig } from '../platform/config.js';

/**
 * The composition root: the only place in core that names plugins (Principle 3).
 * Defaults here are the lowest config layer; FRIDAY__<PORT>__* env vars and adapter_binding rows override them.
 */
export function buildComposition(
  config: AppConfig,
  env: NodeJS.ProcessEnv = process.env,
): Composition {
  const defaults: Record<string, BindingInput[]> = {
    queue: [{ adapterId: 'pg-boss', config: { connectionString: config.DATABASE_URL } }],
    supplier: [{ adapterId: 'demo' }],
  };
  if (config.NODE_ENV !== 'production') defaults.auth = [{ adapterId: 'dev' }];
  if (env.ANTHROPIC_API_KEY)
    defaults.llm = [{ adapterId: 'anthropic', config: { apiKey: env.ANTHROPIC_API_KEY } }];

  return { plugins: [authDev, llmAnthropic, queuePgboss, supplierDemo], defaults, env };
}
