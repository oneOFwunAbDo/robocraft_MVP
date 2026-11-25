import { defineAdapter, definePlugin, definePort, defineTool } from '@friday/adapter-kit';
import { z } from 'zod';

/**
 * A demo business integration: a bakery's stock and its suppliers, in memory.
 * It shows the shape of a real integration plugin: its own port (SupplierPort), an adapter, and
 * agent tools with risk tiers. The core never imports it (adapters.md §4).
 */

export interface StockItem {
  readonly sku: string;
  readonly name: string;
  readonly unit: string;
  stock: number;
  onOrder: number;
  readonly reorderPoint: number;
  readonly target: number;
  readonly supplier: string;
  readonly unitPrice: number;
  readonly deliveryDays: number;
}

export interface Order {
  readonly orderId: string;
  readonly sku: string;
  readonly qty: number;
  readonly total: number;
  readonly currency: string;
  readonly supplier: string;
  readonly eta: string;
}

export interface SupplierPort {
  stock(): Promise<StockItem[]>;
  quote(
    sku: string,
    qty: number,
  ): Promise<{
    supplier: string;
    unitPrice: number;
    total: number;
    currency: string;
    deliveryDays: number;
  }>;
  placeOrder(sku: string, qty: number): Promise<Order>;
  orders(): Promise<Order[]>;
}
export const SupplierPort = definePort<SupplierPort>('supplier');

const BAKERY: StockItem[] = [
  {
    sku: 'flour-25kg',
    name: 'Flour (25 kg bag)',
    unit: 'bag',
    stock: 4,
    onOrder: 0,
    reorderPoint: 15,
    target: 44,
    supplier: 'Al-Nour Mills',
    unitPrice: 16,
    deliveryDays: 1,
  },
  {
    sku: 'butter-kg',
    name: 'Butter',
    unit: 'kg',
    stock: 12,
    onOrder: 0,
    reorderPoint: 20,
    target: 40,
    supplier: 'Jordan Dairy Co.',
    unitPrice: 7.5,
    deliveryDays: 2,
  },
  {
    sku: 'yeast-500g',
    name: 'Dry yeast (500 g pack)',
    unit: 'pack',
    stock: 3,
    onOrder: 0,
    reorderPoint: 10,
    target: 25,
    supplier: 'Levant Baking Supplies',
    unitPrice: 2.8,
    deliveryDays: 2,
  },
  {
    sku: 'sugar-50kg',
    name: 'Sugar (50 kg bag)',
    unit: 'bag',
    stock: 6,
    onOrder: 0,
    reorderPoint: 4,
    target: 10,
    supplier: 'Levant Baking Supplies',
    unitPrice: 38,
    deliveryDays: 3,
  },
  {
    sku: 'eggs-tray',
    name: 'Eggs (tray of 30)',
    unit: 'tray',
    stock: 30,
    onOrder: 0,
    reorderPoint: 20,
    target: 50,
    supplier: 'Jordan Dairy Co.',
    unitPrice: 4.2,
    deliveryDays: 1,
  },
];

export class DemoSupplier implements SupplierPort {
  readonly #items: StockItem[];
  readonly #orders: Order[] = [];
  readonly #currency: string;

  constructor(currency = 'JOD', items: StockItem[] = BAKERY) {
    this.#currency = currency;
    this.#items = items.map((i) => ({ ...i }));
  }

  async stock(): Promise<StockItem[]> {
    return this.#items.map((i) => ({ ...i }));
  }

  async quote(sku: string, qty: number) {
    const item = this.#item(sku);
    const total = round(item.unitPrice * qty);
    return {
      supplier: item.supplier,
      unitPrice: item.unitPrice,
      total,
      currency: this.#currency,
      deliveryDays: item.deliveryDays,
    };
  }

  async placeOrder(sku: string, qty: number): Promise<Order> {
    const item = this.#item(sku);
    const eta = new Date(Date.now() + item.deliveryDays * 86_400_000).toISOString().slice(0, 10);
    const order: Order = {
      orderId: `PO-${1001 + this.#orders.length}`,
      sku,
      qty,
      total: round(item.unitPrice * qty),
      currency: this.#currency,
      supplier: item.supplier,
      eta,
    };
    item.onOrder += qty;
    this.#orders.push(order);
    return order;
  }

  async orders(): Promise<Order[]> {
    return [...this.#orders];
  }

  #item(sku: string): StockItem {
    const item = this.#items.find((i) => i.sku === sku);
    if (!item)
      throw new Error(`Unknown item "${sku}". Known: ${this.#items.map((i) => i.sku).join(', ')}`);
    return item;
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000;

const OrderInput = z.object({
  sku: z.string().describe('Item code from inventory.check, e.g. "flour-25kg"'),
  qty: z.number().int().positive().max(10_000),
});
const OrderOutput = z.object({
  orderId: z.string(),
  sku: z.string(),
  qty: z.number(),
  total: z.number(),
  currency: z.string(),
  supplier: z.string(),
  eta: z.string(),
});

export const tools = [
  defineTool({
    id: 'inventory.check',
    description:
      'Current stock of the business: quantity on hand, quantity already on order, the reorder point and the target level for each item. An item is low when stock + onOrder is below its reorder point.',
    risk: 'T0_READ',
    latency: 'fast',
    input: z.object({ sku: z.string().optional() }),
    output: z.object({
      items: z.array(
        z.object({
          sku: z.string(),
          name: z.string(),
          unit: z.string(),
          stock: z.number(),
          onOrder: z.number(),
          reorderPoint: z.number(),
          target: z.number(),
          low: z.boolean(),
        }),
      ),
    }),
    run: async ({ sku }, ctx) => {
      const all = await (await ctx.port(SupplierPort)).stock();
      return {
        items: all
          .filter((i) => !sku || i.sku === sku)
          .map((i) => ({
            sku: i.sku,
            name: i.name,
            unit: i.unit,
            stock: i.stock,
            onOrder: i.onOrder,
            reorderPoint: i.reorderPoint,
            target: i.target,
            low: i.stock + i.onOrder < i.reorderPoint,
          })),
      };
    },
  }),
  defineTool({
    id: 'supplier.quote',
    description:
      'Price and delivery time for ordering a quantity of an item from its usual supplier. Does not order anything.',
    risk: 'T0_READ',
    latency: 'fast',
    input: OrderInput,
    output: z.object({
      supplier: z.string(),
      unitPrice: z.number(),
      total: z.number(),
      currency: z.string(),
      deliveryDays: z.number(),
    }),
    run: async ({ sku, qty }, ctx) => (await ctx.port(SupplierPort)).quote(sku, qty),
  }),
  defineTool({
    id: 'supplier.placeOrder',
    description:
      "Place an order with the item's usual supplier. This spends money: if it is above the owner's limit, the system pauses it and asks the owner first.",
    risk: 'T2_FINANCIAL',
    latency: 'fast',
    input: OrderInput,
    output: OrderOutput,
    run: async ({ sku, qty }, ctx) => (await ctx.port(SupplierPort)).placeOrder(sku, qty),
    spend: async ({ sku, qty }, ctx) => {
      const q = await (await ctx.port(SupplierPort)).quote(sku, qty);
      return { amount: q.total, currency: q.currency };
    },
    describe: async ({ sku, qty }, ctx) => {
      const port = await ctx.port(SupplierPort);
      const [item] = (await port.stock()).filter((i) => i.sku === sku);
      const q = await port.quote(sku, qty);
      return `Order ${qty} × ${item?.name ?? sku} from ${q.supplier} for ${q.total} ${q.currency}`;
    },
  }),
  defineTool({
    id: 'supplier.listOrders',
    description: 'Orders placed so far, with totals and expected delivery dates.',
    risk: 'T0_READ',
    latency: 'fast',
    input: z.object({}),
    output: z.object({ orders: z.array(OrderOutput) }),
    run: async (_input, ctx) => ({ orders: await (await ctx.port(SupplierPort)).orders() }),
  }),
];

export default definePlugin({
  id: 'supplier-demo',
  version: '0.1.0',
  factories: [
    defineAdapter({
      port: SupplierPort,
      id: 'demo',
      configSchema: z.object({ currency: z.string().length(3).default('JOD') }),
      // One instance per tenant (the resolver caches per tenant), so each demo business has its own stock.
      create: (cfg) => new DemoSupplier(cfg.currency),
    }),
  ],
  tools,
});
