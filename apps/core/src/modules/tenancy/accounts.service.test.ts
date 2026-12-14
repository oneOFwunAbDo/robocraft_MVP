import { describe, expect, it } from 'vitest';
import { checkPassword, hashPassword, SessionTokens } from './accounts.service.js';

describe('passwords', () => {
  it('accepts the right password and rejects others', async () => {
    const stored = await hashPassword('correct horse');
    expect(stored.startsWith('scrypt$')).toBe(true);
    expect(stored).not.toContain('correct horse');
    expect(await checkPassword('correct horse', stored)).toBe(true);
    expect(await checkPassword('correct hors', stored)).toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'));
  });
});

describe('session tokens', () => {
  const tokens = new SessionTokens('x'.repeat(32));
  const claims = { sub: 'acct-1', org: 'org-1', orgName: 'Shop', name: 'Sam', exp: 2_000_000_000 };

  it('round-trips its own tokens', () => {
    expect(tokens.verify(tokens.sign(claims), 1_000)).toEqual(claims);
  });

  it('rejects tampered, foreign and expired tokens', () => {
    const token = tokens.sign(claims);
    const [p, body, mac] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...claims, org: 'org-2' })).toString('base64url');
    expect(tokens.verify(`${p}.${forged}.${mac}`)).toBeNull();
    expect(new SessionTokens('y'.repeat(32)).verify(token)).toBeNull();
    expect(tokens.verify(`${p}.${body}.${mac}`, 2_000_000_001_000)).toBeNull();
    expect(tokens.verify('dev:acme:sam')).toBeNull();
  });
});
