import {
  defineAdapter,
  definePlugin,
  type SupplierOrder,
  SupplierPort,
  type SupplierReceipt,
} from '@friday/adapter-kit';
import { z } from 'zod';

/**
 * A demo supplier channel: it accepts every purchase order and answers with a reference and a
 * delivery date, without contacting anyone. It shows the shape of a real channel plugin (email,
 * WhatsApp, a supplier portal). The business's stock list lives in core, not here, so the demo
 * works for any kind of business.
 */
export class DemoSupplier implements SupplierPort {
  readonly #seen = new Map<string, SupplierReceipt>();
  #next = 1001;

  constructor(
    private readonly defaultDeliveryDays = 2,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async placeOrder(order: SupplierOrder): Promise<SupplierReceipt> {
    if (order.qty <= 0) throw new Error('Quantity must be positive');
    const earlier = this.#seen.get(order.orderId);
    if (earlier) return earlier; // a retry of the same order
    const days = order.deliveryDays ?? this.defaultDeliveryDays;
    const receipt = {
      reference: `PO-${this.#next++}`,
      eta: new Date(this.now().getTime() + days * 86_400_000).toISOString().slice(0, 10),
    };
    this.#seen.set(order.orderId, receipt);
    return receipt;
  }
}

export default definePlugin({
  id: 'supplier-demo',
  version: '0.2.0',
  factories: [
    defineAdapter({
      port: SupplierPort,
      id: 'demo',
      configSchema: z.object({
        deliveryDays: z.coerce.number().int().min(0).max(60).default(2),
      }),
      create: (cfg) => new DemoSupplier(cfg.deliveryDays),
    }),
  ],
});
