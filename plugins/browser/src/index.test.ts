import { describe, expect, it } from 'vitest';
import { spendsMoney } from './index.js';

describe('spendsMoney', () => {
  it('flags buttons that complete a payment', () => {
    for (const label of [
      'Pay $12.00',
      'Place your order',
      'Buy now',
      'Confirm payment',
      'ادفع الآن',
    ])
      expect(spendsMoney(label), label).toBe(true);
  });

  it('lets ordinary navigation through', () => {
    for (const label of ['Proceed to checkout', 'Add to cart', 'Payment methods', 'Search', 'Next'])
      expect(spendsMoney(label), label).toBe(false);
  });
});
