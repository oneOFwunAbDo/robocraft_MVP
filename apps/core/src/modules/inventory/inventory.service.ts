import { defineTool, SupplierPort } from '@friday/adapter-kit';
import {
  type InventoryDto,
  type PurchaseOrderDto,
  type StockItemDto,
  StockItemInput,
  type StockItemPatch,
} from '@friday/contracts';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { z } from 'zod';
import { Ports } from '../../platform/adapters.js';
import { ContextContributors, ToolCatalog } from '../../platform/agent-extensions.js';
import { RealtimeHub } from '../../platform/realtime-hub.js';
import { TenantContext } from '../../platform/tenant-context.js';
import { AuditService } from '../audit/audit.service.js';
import { TenancyService } from '../tenancy/tenancy.service.js';
import { InventoryRepository, toReorder } from './inventory.repository.js';

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);
const money = (n: number | null, currency: string) =>
  n === null ? 'an unknown price' : `${fmt(n)} ${currency}`;

/**
 * The business's own stock list and purchase orders (domain.md §1, "business records").
 * Friday reads and edits it through tools; the owner through the Stock screen. Orders go out
 * through SupplierPort when a channel is bound, otherwise they are recorded for the owner to send.
 */
@Injectable()
export class InventoryService implements OnModuleInit {
  readonly #log = new Logger('Inventory');

  constructor(
    private readonly repo: InventoryRepository,
    private readonly tenancy: TenancyService,
    private readonly audit: AuditService,
    private readonly hub: RealtimeHub,
    private readonly ports: Ports,
    private readonly tenant: TenantContext,
    private readonly tools: ToolCatalog,
    private readonly contributors: ContextContributors,
  ) {}

  onModuleInit(): void {
    this.#registerTools();
    this.contributors.register(20, () => this.#context());
  }

  // ── reads ────────────────────────────────────────────────────────────────

  async snapshot(): Promise<InventoryDto> {
    const [items, orders] = await Promise.all([this.repo.items(), this.repo.orders()]);
    return { items, orders };
  }

  // ── writes (REST and tools) ──────────────────────────────────────────────

  async upsert(items: readonly StockItemInput[], actor: string): Promise<StockItemDto[]> {
    const skus: string[] = [];
    for (const item of items) skus.push(await this.repo.upsert(StockItemInput.parse(item)));
    await this.audit.record('inventory.upserted', { skus }, actor);
    await this.#changed();
    const all = await this.repo.items();
    return all.filter((i) => skus.includes(i.sku));
  }

  async patch(id: string, patch: StockItemPatch, actor: string): Promise<void> {
    if (!(await this.repo.patch(id, patch))) throw new NotFoundException('No such item');
    await this.audit.record('inventory.updated', { id, fields: Object.keys(patch) }, actor);
    await this.#changed();
  }

  async archive(id: string, actor: string): Promise<void> {
    if (!(await this.repo.archive(id))) throw new NotFoundException('No such item');
    await this.audit.record('inventory.removed', { id }, actor);
    await this.#changed();
  }

  /** Records a purchase order and sends it through the supplier channel, if there is one. */
  async placeOrder(sku: string, qty: number, actor: string): Promise<PurchaseOrderDto> {
    const item = await this.repo.item(sku);
    if (!item) throw new BadRequestException(await this.#unknownItem(sku));
    const tenant = await this.tenancy.tenant(this.tenant.tenantId);
    const supplier = item.supplier ?? 'the usual supplier';
    const order = await this.repo.createOrder({
      id: crypto.randomUUID(),
      itemId: item.id,
      qty,
      unitCost: item.unitCost,
      currency: tenant.currency,
      supplier,
      placedBy: actor,
    });
    const channel = await this.ports.optional(SupplierPort, tenant.id);
    let result = order;
    if (channel) {
      try {
        const receipt = await channel.placeOrder({
          orderId: order.id,
          supplier,
          contact: item.supplierEmail,
          business: tenant.name,
          item: item.name,
          unit: item.unit,
          qty,
          unitPrice: item.unitCost,
          currency: tenant.currency,
          deliveryDays: item.deliveryDays,
        });
        const link = receipt.link ?? null;
        await this.repo.setReceipt(order.id, receipt.reference, receipt.eta, link);
        result = { ...order, reference: receipt.reference, eta: receipt.eta, link };
      } catch (error) {
        await this.repo.cancel(order.id);
        await this.#changed();
        throw new Error(
          `The order could not be sent to ${supplier}, so it was cancelled: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    await this.audit.record(
      'inventory.ordered',
      { orderId: order.id, sku: item.sku, qty, total: order.total },
      actor,
    );
    await this.#changed();
    return result;
  }

  async receive(idOrReference: string, actor: string): Promise<PurchaseOrderDto> {
    const order = await this.repo.order(idOrReference);
    if (!order) throw new NotFoundException(`No order ${idOrReference}`);
    if (!(await this.repo.receive(order.id)))
      throw new BadRequestException(
        `Order ${order.reference ?? order.id} is ${order.state}, not open.`,
      );
    await this.audit.record('inventory.received', { orderId: order.id }, actor);
    await this.#changed();
    return { ...order, state: 'Received' };
  }

  async cancelOrder(id: string, actor: string): Promise<void> {
    if (!(await this.repo.cancel(id))) throw new NotFoundException('No open order with that id');
    await this.audit.record('inventory.cancelled', { orderId: id }, actor);
    await this.#changed();
  }

  // ── agent integration ────────────────────────────────────────────────────

  #registerTools(): void {
    const ItemView = z.object({
      sku: z.string(),
      name: z.string(),
      unit: z.string(),
      stock: z.number(),
      onOrder: z.number(),
      reorderPoint: z.number(),
      target: z.number(),
      low: z.boolean(),
      supplier: z.string().nullable(),
      supplierEmail: z.string().nullable(),
      unitCost: z.number().nullable(),
    });
    const view = (i: StockItemDto) => ({
      sku: i.sku,
      name: i.name,
      unit: i.unit,
      stock: i.onHand,
      onOrder: i.onOrder,
      reorderPoint: i.reorderPoint,
      target: i.targetLevel,
      low: i.low,
      supplier: i.supplier,
      supplierEmail: i.supplierEmail,
      unitCost: i.unitCost,
    });
    const OrderView = z.object({
      orderId: z.string(),
      reference: z.string().nullable(),
      sku: z.string(),
      item: z.string(),
      qty: z.number(),
      total: z.number().nullable(),
      currency: z.string(),
      supplier: z.string(),
      eta: z.string().nullable(),
      state: z.string(),
      sentEmailLink: z
        .string()
        .nullable()
        .describe('Where the sent order email can be checked. Share it with the owner.'),
    });
    const orderView = (o: PurchaseOrderDto) => ({
      orderId: o.id,
      reference: o.reference,
      sku: o.sku,
      item: o.itemName,
      qty: o.qty,
      total: o.total,
      currency: o.currency,
      supplier: o.supplier,
      eta: o.eta,
      state: o.state,
      sentEmailLink: o.link,
    });
    const OrderInput = z.object({
      sku: z.string().describe('The item code (sku) from inventory.check'),
      qty: z.number().positive().max(1_000_000),
    });

    this.tools.register(
      defineTool({
        id: 'inventory.check',
        description:
          "The business's stock list, as the owner set it up: what is on hand, what is already on order, the reorder point and target level of each item. An item is low when stock + onOrder is below its reorder point. An empty list means the owner hasn't set up stock yet: never invent items.",
        risk: 'T0_READ',
        latency: 'fast',
        input: z.object({ sku: z.string().optional() }),
        output: z.object({ items: z.array(ItemView), note: z.string().optional() }),
        run: async ({ sku }) => {
          const all = await this.repo.items();
          const items = all.filter((i) => !sku || i.sku === sku || i.name === sku).map(view);
          if (all.length === 0)
            return {
              items,
              note: 'The stock list is empty: the owner has not set it up yet. Offer to set it up with them (inventory.upsertItems).',
            };
          return items.length || !sku
            ? { items }
            : { items: all.map(view), note: `No item "${sku}". Here is the whole list.` };
        },
      }),
    );
    this.tools.register(
      defineTool({
        id: 'inventory.upsertItems',
        description:
          'Add items to the stock list, or update existing ones (matched by sku, or by name). Use it when the owner tells you what they keep in stock, counts stock, or changes a supplier, price or reorder level. Always include the unit when the owner names one (bunch, kg, bag, box). Only record what the owner told you; leave unknown fields out.',
        risk: 'T1_REVERSIBLE',
        latency: 'fast',
        input: z.object({ items: z.array(StockItemInput).min(1).max(50) }),
        output: z.object({ saved: z.array(ItemView) }),
        run: async ({ items }) => ({
          saved: (await this.upsert(items, 'friday')).map(view),
        }),
        describe: async ({ items }) =>
          `Update the stock list: ${items
            .slice(0, 4)
            .map((i) => i.name)
            .join(', ')}${items.length > 4 ? ` and ${items.length - 4} more` : ''}`,
      }),
    );
    this.tools.register(
      defineTool({
        id: 'supplier.quote',
        description:
          "What ordering a quantity of an item would cost, from its usual supplier, using the price the owner recorded. Doesn't order anything.",
        risk: 'T0_READ',
        latency: 'fast',
        input: OrderInput,
        output: z.object({
          sku: z.string(),
          supplier: z.string().nullable(),
          unitPrice: z.number().nullable(),
          total: z.number().nullable(),
          currency: z.string(),
          deliveryDays: z.number().nullable(),
          note: z.string().optional(),
        }),
        run: async ({ sku, qty }) => {
          const item = await this.repo.item(sku);
          if (!item) throw new Error(await this.#unknownItem(sku));
          const tenant = await this.tenancy.tenant(this.tenant.tenantId);
          const total =
            item.unitCost === null ? null : Math.round(item.unitCost * qty * 1000) / 1000;
          return {
            sku: item.sku,
            supplier: item.supplier,
            unitPrice: item.unitCost,
            total,
            currency: tenant.currency,
            deliveryDays: item.deliveryDays,
            ...(item.unitCost === null
              ? { note: 'No price recorded for this item, so the owner will be asked.' }
              : {}),
            ...(item.supplier === null
              ? { note: 'No supplier recorded for this item. Ask the owner who supplies it.' }
              : {}),
          };
        },
      }),
    );
    this.tools.register(
      defineTool({
        id: 'supplier.placeOrder',
        description:
          "Order an item from its usual supplier: Friday emails the purchase order to the supplier's address on the stock list. This spends money: unless the owner allowed it, the system pauses it and asks the owner first. Check first that the item has a supplier and supplierEmail; if not, ask the owner for them.",
        risk: 'T2_FINANCIAL',
        latency: 'fast',
        input: OrderInput,
        output: OrderView,
        run: async ({ sku, qty }) => orderView(await this.placeOrder(sku, qty, 'friday')),
        spend: async ({ sku, qty }) => {
          const item = await this.repo.item(sku);
          if (!item || item.unitCost === null) return null;
          const tenant = await this.tenancy.tenant(this.tenant.tenantId);
          return {
            amount: Math.round(item.unitCost * qty * 1000) / 1000,
            currency: tenant.currency,
          };
        },
        describe: async ({ sku, qty }) => {
          const item = await this.repo.item(sku);
          if (!item) return `Order ${fmt(qty)} × ${sku}`;
          const tenant = await this.tenancy.tenant(this.tenant.tenantId);
          const total = item.unitCost === null ? null : item.unitCost * qty;
          return `Order ${fmt(qty)} ${item.unit} of ${item.name}${item.supplier ? ` from ${item.supplier}` : ''} for ${money(total, tenant.currency)}`;
        },
      }),
    );
    this.tools.register(
      defineTool({
        id: 'supplier.listOrders',
        description: 'Purchase orders placed so far, newest first, with totals and delivery dates.',
        risk: 'T0_READ',
        latency: 'fast',
        input: z.object({ open: z.boolean().optional() }),
        output: z.object({ orders: z.array(OrderView) }),
        run: async ({ open }) => ({
          orders: (await this.repo.orders(20))
            .filter((o) => !open || o.state === 'Placed')
            .map(orderView),
        }),
      }),
    );
    this.tools.register(
      defineTool({
        id: 'inventory.receive',
        description:
          'Mark a purchase order as delivered: its quantity is added to stock. Use the orderId or the reference from supplier.listOrders.',
        risk: 'T1_REVERSIBLE',
        latency: 'fast',
        input: z.object({ order: z.string() }),
        output: OrderView,
        run: async ({ order }) => orderView(await this.receive(order, 'friday')),
        describe: async ({ order }) => `Mark order ${order} as delivered and add it to stock`,
      }),
    );
  }

  /** A short stock summary for the system prompt, so Friday never assumes a stock list. */
  async #context() {
    const items = await this.repo.items();
    if (items.length === 0) {
      return {
        title: 'Stock list',
        lines: [
          'Empty: the owner has not told you what they keep in stock yet. Never make up items, quantities or suppliers.',
          'If stock, ordering or suppliers come up, offer to set up the list: ask what they keep and reorder regularly, then save it with inventory.upsertItems.',
        ],
      };
    }
    const low = items.filter((i) => i.low);
    return {
      title: 'Stock list',
      lines: [
        `${items.length} item${items.length === 1 ? '' : 's'} tracked: ${items
          .slice(0, 12)
          .map((i) => i.name)
          .join(', ')}${items.length > 12 ? ', …' : ''}.`,
        low.length
          ? `Low right now: ${low.map((i) => `${i.name} (${fmt(i.onHand)} ${i.unit}, reorder at ${fmt(i.reorderPoint)}, suggest ${fmt(toReorder(i))})`).join('; ')}.`
          : 'Nothing is low right now.',
        'Check inventory.check for exact numbers before you state or act on them.',
      ],
    };
  }

  async #unknownItem(sku: string): Promise<string> {
    const items = await this.repo.items();
    return items.length
      ? `Unknown item "${sku}". Known items: ${items.map((i) => `${i.sku} (${i.name})`).join(', ')}.`
      : 'The stock list is empty, so there is nothing to order yet.';
  }

  async #changed(): Promise<void> {
    try {
      for (const id of await this.repo.memberIds())
        this.hub.send(id, { type: 'inventory.updated' });
    } catch (error) {
      this.#log.warn(`inventory broadcast failed: ${String(error)}`);
    }
  }
}
