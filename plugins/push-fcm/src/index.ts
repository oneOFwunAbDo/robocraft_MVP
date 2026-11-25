import { createSign } from 'node:crypto';
import {
  defineAdapter,
  definePlugin,
  type PushMessage,
  PushPort,
  type PushResult,
  secret,
} from '@friday/adapter-kit';
import { z } from 'zod';

/**
 * PushPort on Firebase Cloud Messaging (HTTP v1), with a service account and no Firebase SDK.
 * High-priority data messages wake the Android app to ring (ADR-0003).
 */

export const configSchema = z.object({
  projectId: z.string().min(1),
  clientEmail: z.email(),
  /** The service account's PEM private key. "\n" escapes (from env vars) are accepted. */
  privateKey: secret(),
  endpoint: z.url().default('https://fcm.googleapis.com'),
  tokenUrl: z.url().default('https://oauth2.googleapis.com/token'),
});
export type FcmConfig = z.infer<typeof configSchema>;

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url');

export class FcmPush implements PushPort {
  #token: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly cfg: FcmConfig,
    private readonly http: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  async send(deviceToken: string, message: PushMessage): Promise<PushResult> {
    const access = await this.#accessToken();
    const body = {
      message: {
        token: deviceToken,
        data: message.data,
        ...(message.kind === 'notification' && message.notification
          ? { notification: message.notification }
          : {}),
        android: {
          priority: message.priority === 'high' ? 'HIGH' : 'NORMAL',
          ...(message.ttlSeconds !== undefined ? { ttl: `${message.ttlSeconds}s` } : {}),
        },
      },
    };
    let res: Response;
    try {
      res = await this.http(
        `${this.cfg.endpoint}/v1/projects/${this.cfg.projectId}/messages:send`,
        {
          method: 'POST',
          headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
    } catch (error) {
      return { status: 'failed', reason: `network: ${String(error)}`, retryable: true };
    }
    if (res.ok) {
      const { name } = (await res.json()) as { name?: string };
      return { status: 'sent', messageId: name ?? 'unknown' };
    }
    const text = await res.text();
    if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(text))
      return { status: 'invalid-token' };
    if (res.status === 400 && /INVALID_ARGUMENT/.test(text) && /token/i.test(text))
      return { status: 'invalid-token' };
    if (res.status === 401) this.#token = null;
    return {
      status: 'failed',
      reason: `FCM ${res.status}: ${text.slice(0, 300)}`,
      retryable: res.status === 401 || res.status === 429 || res.status >= 500,
    };
  }

  async #accessToken(): Promise<string> {
    const nowS = Math.floor(this.now() / 1000);
    if (this.#token && this.#token.expiresAt - 60 > nowS) return this.#token.value;
    const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = b64url(
      JSON.stringify({
        iss: this.cfg.clientEmail,
        scope: SCOPE,
        aud: this.cfg.tokenUrl,
        iat: nowS,
        exp: nowS + 3600,
      }),
    );
    const signer = createSign('RSA-SHA256');
    signer.update(`${header}.${claims}`);
    const signature = signer
      .sign(this.cfg.privateKey.replaceAll('\\n', '\n'))
      .toString('base64url');
    const res = await this.http(this.cfg.tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${header}.${claims}.${signature}`,
      }),
    });
    if (!res.ok)
      throw new Error(`FCM auth failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.#token = { value: json.access_token, expiresAt: nowS + json.expires_in };
    return json.access_token;
  }
}

export default definePlugin({
  id: 'push-fcm',
  version: '0.1.0',
  factories: [
    defineAdapter({
      port: PushPort,
      id: 'fcm',
      configSchema,
      create: (cfg) => new FcmPush(cfg),
    }),
  ],
});
