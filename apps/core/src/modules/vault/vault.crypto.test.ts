import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { cardBrand, seal, unseal } from './vault.crypto.js';

describe('vault crypto', () => {
  const key = randomBytes(32);

  it('round-trips and never stores the plain text', () => {
    const sealed = seal(key, '4242424242424242');
    expect(sealed).not.toContain('4242');
    expect(unseal(key, sealed)).toBe('4242424242424242');
  });

  it('refuses a wrong key or a tampered entry', () => {
    const sealed = seal(key, 'secret');
    expect(() => unseal(randomBytes(32), sealed)).toThrow();
    const [iv, tag, data] = sealed.split('.');
    expect(() => unseal(key, `${iv}.${tag}.${data?.slice(0, -2)}AA`)).toThrow();
  });

  it('names the card brand', () => {
    expect(cardBrand('4242424242424242')).toBe('Visa');
    expect(cardBrand('5555555555554444')).toBe('Mastercard');
  });
});
