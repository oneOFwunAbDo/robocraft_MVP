import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap.js';
import { buildComposition } from './composition/index.js';
import { loadConfig } from './platform/config.js';

const config = loadConfig();
const app = await createApp(config, buildComposition(config));
await app.listen(config.PORT);
new Logger('Friday').log(`Core listening on :${config.PORT} (${config.NODE_ENV})`);
