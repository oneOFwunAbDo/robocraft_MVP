import { describe, expect, it } from 'vitest';
import { DemoSupplier } from './index.js';

const order = {
  orderId: 'o-1',
  supplier: 'Petal Wholesale',
  contact: null,
  business: 'Sample Shop',
  item: 'Red roses (bunch of 20)',
  unit: 'bunch',
  qty: 12,
  unitPrice: 9.5,
  currency: 'JOD',
  deliveryDays: 1,
};

describe('demo supplier', () => {
  const now = () => new Date('2026-12-05T10:00:00Z');

  it('accepts any item and dates the delivery from its delivery time', async () => {
    const receipt = await new DemoSupplier(2, now).placeOrder(order);
    expect(receipt).toEqual({ reference: 'PO-1001', eta: '2026-12-06' });
  });

  it('uses the default delivery time when the item has none', async () => {
    const receipt = await new DemoSupplier(3, now).placeOrder({ ...order, deliveryDays: null });
    expect(receipt.eta).toBe('2026-12-08');
  });

  it('answers a retried order with the same reference', async () => {
    const s = new DemoSupplier(2, now);
    const a = await s.placeOrder(order);
    const b = await s.placeOrder(order);
    expect(b).toEqual(a);
    expect((await s.placeOrder({ ...order, orderId: 'o-2' })).reference).toBe('PO-1002');
  });

  it('rejects empty orders', async () => {
    await expect(new DemoSupplier().placeOrder({ ...order, qty: 0 })).rejects.toThrow(/positive/);
  });
});
