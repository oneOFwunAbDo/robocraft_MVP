import { describe, expect, it } from 'vitest';
import { DemoSupplier } from './index.js';

describe('demo supplier', () => {
  it('starts with flour low, and restocking it costs 640 JOD', async () => {
    const s = new DemoSupplier();
    const flour = (await s.stock()).find((i) => i.sku === 'flour-25kg');
    expect(flour && flour.stock + flour.onOrder < flour.reorderPoint).toBe(true);
    expect((await s.quote('flour-25kg', 40)).total).toBe(640);
  });

  it('an order counts as on order, so it is not ordered twice', async () => {
    const s = new DemoSupplier();
    const order = await s.placeOrder('flour-25kg', 40);
    expect(order).toMatchObject({
      orderId: 'PO-1001',
      total: 640,
      currency: 'JOD',
      supplier: 'Al-Nour Mills',
    });
    expect((await s.stock()).find((i) => i.sku === 'flour-25kg')?.onOrder).toBe(40);
  });

  it('rejects unknown items with the known codes', async () => {
    await expect(new DemoSupplier().quote('caviar', 1)).rejects.toThrow(/flour-25kg/);
  });
});
