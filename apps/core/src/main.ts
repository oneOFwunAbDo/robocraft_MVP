import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap.js';
import { buildComposition } from './composition/index.js';
import { loadConfig } from './platform/config.js';

const config = loadConfig();
const composition = buildComposition(config);
const app = await createApp(config, composition);
await app.listen(config.PORT);
const log = new Logger('Friday');
log.log(`Core listening on :${config.PORT} (${config.NODE_ENV})`);
const model = composition.defaults?.llm?.[0]?.adapterId ?? process.env.FRIDAY__LLM__ADAPTER;
if (model === 'demo')
  log.warn(
    'Friday is on the offline demo model: install the Claude Code CLI (or set FRIDAY__LLM__COMMAND to it), or set ANTHROPIC_API_KEY.',
  );
else log.log(`Model: ${model ?? 'from FRIDAY__LLM__*'}`);
