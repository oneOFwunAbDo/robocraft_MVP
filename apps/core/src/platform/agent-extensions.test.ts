import { describe, expect, it } from 'vitest';
import { addressKey, OwnAddresses } from './agent-extensions.js';

describe('OwnAddresses', () => {
  const own = new OwnAddresses();
  own.register(async () => ['+962 79 123 4567', 'Owner@Shop.example', '@owner_handle']);

  it('matches the owner by phone, email or name, however they are written', async () => {
    await expect(own.covers('t', '0791234567')).resolves.toBe(true);
    await expect(own.covers('t', 'owner@shop.example')).resolves.toBe(true);
    await expect(own.covers('t', 'owner_handle')).resolves.toBe(true);
  });

  it('needs every recipient to be the owner', async () => {
    await expect(own.covers('t', 'owner@shop.example, someone@else.example')).resolves.toBe(false);
    await expect(own.covers('t', '+962 79 999 0000')).resolves.toBe(false);
    await expect(own.covers('t', '')).resolves.toBe(false);
  });

  it('keys phone numbers by their last nine digits', () => {
    expect(addressKey('+962791234567')).toBe(addressKey('079 123 4567'));
  });
});
