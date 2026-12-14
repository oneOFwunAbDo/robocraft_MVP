import { describe, expect, it } from 'vitest';
import { hostOf, siteMatches } from './vault.service.js';

describe('where a saved login may be filled', () => {
  it('allows the site and its subdomains', () => {
    expect(siteMatches(hostOf('https://www.shop.example/login'), 'shop.example')).toBe(true);
    expect(siteMatches(hostOf('https://accounts.shop.example/'), 'shop.example')).toBe(true);
  });

  it('refuses look-alikes', () => {
    expect(siteMatches(hostOf('https://shop.example.evil.test/'), 'shop.example')).toBe(false);
    expect(siteMatches(hostOf('https://evilshop.example/'), 'shop.example')).toBe(false);
    expect(siteMatches(hostOf('not a url'), 'shop.example')).toBe(false);
  });
});
