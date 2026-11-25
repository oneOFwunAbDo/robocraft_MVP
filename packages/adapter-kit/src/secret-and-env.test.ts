import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { envConfigSource } from './config.js';
import { REDACTED, redact, secret } from './secret.js';

describe('redact', () => {
  it('hides secret fields, including optional and nested ones', () => {
    const schema = z.object({
      apiKey: secret(),
      backupKey: secret().optional(),
      voice: z.string(),
      nested: z.object({ token: secret() }),
      list: z.array(z.object({ pass: secret(), name: z.string() })),
    });
    expect(
      redact(schema, {
        apiKey: 'sk-1',
        backupKey: 'sk-2',
        voice: 'calm',
        nested: { token: 't' },
        list: [{ pass: 'p', name: 'n' }],
      }),
    ).toEqual({
      apiKey: REDACTED,
      backupKey: REDACTED,
      voice: 'calm',
      nested: { token: REDACTED },
      list: [{ pass: REDACTED, name: 'n' }],
    });
  });
});

describe('envConfigSource', () => {
  it('reads FRIDAY__<PORT>__ADAPTER and camel-cases the other keys', async () => {
    const source = envConfigSource({
      FRIDAY__APP_UPDATE__ADAPTER: 'github-releases',
      FRIDAY__APP_UPDATE__REPO_NAME: 'friday',
      FRIDAY__APP_UPDATE__POLL_SECONDS: '60',
      FRIDAY__TTS__VOICE_ID: 'ignored-without-adapter',
    });
    expect(await source.bindingsFor('app-update', { tenantId: null })).toEqual([
      {
        adapterId: 'github-releases',
        config: { repoName: 'friday', pollSeconds: '60' },
        priority: 0,
        enabled: true,
      },
    ]);
    expect(await source.bindingsFor('tts', { tenantId: null })).toEqual([]);
  });
});
