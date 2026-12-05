import { describe, expect, it } from 'vitest';
import { parseDevToken } from './index.js';

describe('dev tokens', () => {
  it('parses org, user and optional name', () => {
    expect(parseDevToken('dev:acme:ahmad:Ahmad')).toEqual({
      orgId: 'dev-acme',
      orgName: 'acme (dev)',
      userId: 'dev-acme-ahmad',
      name: 'Ahmad',
    });
    expect(parseDevToken('dev:acme:lina')?.name).toBeUndefined();
    expect(parseDevToken("dev:samis-shop:sami:Sami:Sami's Shop")?.orgName).toBe("Sami's Shop");
  });

  it('rejects anything else', () => {
    for (const t of ['', 'dev:', 'Bearer x', 'dev:a b:c', 'prod:acme:ahmad'])
      expect(parseDevToken(t)).toBeNull();
  });
});
