import { createVerify, generateKeyPairSync } from 'node:crypto';
import { describePushContract } from '@friday/test-kit';
import { describe, expect, it } from 'vitest';
import { configSchema, FcmPush } from './index.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const cfg = configSchema.parse({
  projectId: 'friday-test',
  clientEmail: 'push@friday-test.iam.gserviceaccount.com',
  privateKey: privateKey
    .export({ type: 'pkcs8', format: 'pem' })
    .toString()
    .replaceAll('\n', '\\n'),
});

/** A stand-in for Google's token endpoint and FCM. */
function fakeGoogle() {
  const calls: { url: string; body: string }[] = [];
  const http: typeof fetch = async (input, init) => {
    const url = String(input);
    const body = String(init?.body ?? '');
    calls.push({ url, body });
    if (url.includes('oauth2')) {
      const jwt = new URLSearchParams(body).get('assertion') ?? '';
      const [h, c, s] = jwt.split('.');
      const ok = createVerify('RSA-SHA256')
        .update(`${h}.${c}`)
        .verify(publicKey, Buffer.from(s ?? '', 'base64url'));
      return ok
        ? Response.json({ access_token: 'ya29.test', expires_in: 3600 })
        : new Response('bad signature', { status: 400 });
    }
    const token = (JSON.parse(body) as { message: { token: string } }).message.token;
    if (token === 'dead')
      return Response.json(
        { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } },
        { status: 404 },
      );
    if (token === 'busy') return new Response('quota', { status: 429 });
    return Response.json({ name: `projects/friday-test/messages/${calls.length}` });
  };
  return { http, calls };
}

describePushContract('fcm (fake Google)', () => ({
  port: new FcmPush(cfg, fakeGoogle().http),
  validToken: 'device-1',
  invalidToken: 'dead',
}));

describe('FcmPush', () => {
  it('signs a service-account JWT once and reuses the access token', async () => {
    const g = fakeGoogle();
    const push = new FcmPush(cfg, g.http);
    await push.send('a', { kind: 'data', priority: 'high', data: { x: '1' }, ttlSeconds: 30 });
    await push.send('b', {
      kind: 'notification',
      priority: 'normal',
      data: {},
      notification: { title: 't', body: 'b' },
    });
    expect(g.calls.filter((c) => c.url.includes('oauth2'))).toHaveLength(1);
    const first = JSON.parse(g.calls[1]?.body ?? '{}');
    expect(first.message).toMatchObject({ token: 'a', android: { priority: 'HIGH', ttl: '30s' } });
    expect(first.message.notification).toBeUndefined();
    expect(JSON.parse(g.calls[2]?.body ?? '{}').message.notification).toEqual({
      title: 't',
      body: 'b',
    });
  });

  it('marks rate limits as retryable failures', async () => {
    const push = new FcmPush(cfg, fakeGoogle().http);
    await expect(
      push.send('busy', { kind: 'data', priority: 'high', data: {} }),
    ).resolves.toMatchObject({
      status: 'failed',
      retryable: true,
    });
  });
});
