import { describe, expect, it } from 'vitest';
import { parseDevToken } from './index.js';

describe('dev tokens', () => {
  it('parses org, user and optional name', () => {
    expect(parseDevToken('dev:bakery:ahmad:Ahmad')).toEqual({
      orgId: 'dev-bakery',
      orgName: 'Al-Nour Bakery',
      userId: 'dev-bakery-ahmad',
      name: 'Ahmad',
    });
    expect(parseDevToken('dev:acme:lina')?.name).toBeUndefined();
    expect(parseDevToken("dev:samis-bakery:sami:Sami:Sami's Bakery")?.orgName).toBe(
      "Sami's Bakery",
    );
  });

  it('rejects anything else', () => {
    for (const t of ['', 'dev:', 'Bearer x', 'dev:a b:c', 'prod:bakery:ahmad'])
      expect(parseDevToken(t)).toBeNull();
  });
});
