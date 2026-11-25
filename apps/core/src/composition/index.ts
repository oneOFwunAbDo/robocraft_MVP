import { accessSync, constants } from 'node:fs';
import { delimiter, join } from 'node:path';
import { type BindingInput } from '@friday/adapter-kit';
import authDev from '@friday/plugin-auth-dev';
import llmAnthropic from '@friday/plugin-llm-anthropic';
import llmClaudeCode from '@friday/plugin-llm-claude-code';
import llmDemo from '@friday/plugin-llm-demo';
import pushFcm from '@friday/plugin-push-fcm';
import queuePgboss from '@friday/plugin-queue-pgboss';
import ringPush from '@friday/plugin-ring-push';
import supplierDemo from '@friday/plugin-supplier-demo';
import { type Composition } from '../platform/adapters.js';
import { AppConfig } from '../platform/config.js';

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
  // The model, in order of preference (FRIDAY__LLM__ADAPTER picks one explicitly):
  // the Claude Code CLI with its own login, the API with a key, then the offline demo model.
  const claudeCli = env.FRIDAY__LLM__COMMAND ?? 'claude';
  if (onPath(claudeCli, env)) {
    defaults.llm = [{ adapterId: 'claude-code', config: { command: claudeCli } }];
  } else if (env.ANTHROPIC_API_KEY) {
    defaults.llm = [{ adapterId: 'anthropic', config: { apiKey: env.ANTHROPIC_API_KEY } }];
  } else if (config.NODE_ENV !== 'production') {
    // No key: the offline demo model, so the app still works end to end.
    defaults.llm = [{ adapterId: 'demo' }];
  }
  // Phones ring through push, so ringing is on whenever push is configured (FRIDAY__PUSH__*).
  if (env.FRIDAY__PUSH__ADAPTER) defaults.ring = [{ adapterId: 'push' }];

  return {
    plugins: [
      authDev,
      llmAnthropic,
      llmClaudeCode,
      llmDemo,
      pushFcm,
      queuePgboss,
      ringPush,
      supplierDemo,
    ],
    defaults,
    env,
  };
}

/** True when `command` is an executable path, or found on PATH. */
export function onPath(command: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const candidates = command.includes('/')
    ? [command]
    : (env.PATH ?? '')
        .split(delimiter)
        .filter(Boolean)
        .map((dir) => join(dir, command));
  return candidates.some((file) => {
    try {
      accessSync(file, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}
