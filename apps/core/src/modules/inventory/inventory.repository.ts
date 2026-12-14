import {
  type PurchaseOrderDto,
  type PurchaseOrderState,
  type StockItemDto,
  type StockItemInput,
  type StockItemPatch,
  skuOf,
} from '@friday/contracts';
import { Injectable } from '@nestjs/common';
import { iso, num } from '../../platform/http.js';
import { PrismaService } from '../../platform/prisma.service.js';
import { TenantContext } from '../../platform/tenant-context.js';

type Dec = { toNumber(): number };
interface ItemRow {
  id: string;
  sku: string;
  name: string;
  unit: string;
  onHand: Dec;
  reorderPoint: Dec;
  targetLevel: Dec;
  supplier: string | null;
  supplierEmail: string | null;
  unitCost: Dec | null;
  deliveryDays: number | null;
  notes: string | null;
  updatedAt: Date;
}
interface OrderRow {
  id: string;
  itemId: string;
  qty: Dec;
  unitCost: Dec | null;
  total: Dec | null;
  currency: string;
  supplier: string;
  reference: string | null;
  link: string | null;
  eta: string | null;
  state: string;
  placedBy: string;
  createdAt: Date;
  receivedAt: Date | null;
  item: { sku: string; name: string; unit: string };
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** A stock item is low when what's on hand plus what's on the way is below its reorder point. */
export const isLow = (i: { onHand: number; onOrder: number; reorderPoint: number }) =>
  i.reorderPoint > 0 && i.onHand + i.onOrder < i.reorderPoint;

/** How much to order to get back to the target level (at least 1). */
export const toReorder = (i: StockItemDto) =>
  Math.max(1, round(Math.max(i.targetLevel, i.reorderPoint) - i.onHand - i.onOrder));

@Injectable()
export class InventoryRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  async items(): Promise<StockItemDto[]> {
    const tenantId = this.tenant.tenantId;
    const [rows, onOrder] = await Promise.all([
      this.prisma.db.stockItem.findMany({
        where: { tenantId, archived: false },
        orderBy: { name: 'asc' },
      }),
      this.prisma.db.purchaseOrder.groupBy({
        by: ['itemId'],
        where: { tenantId, state: 'Placed' },
        _sum: { qty: true },
      }),
    ]);
    const pending = new Map(onOrder.map((o) => [o.itemId, o._sum.qty?.toNumber() ?? 0]));
    return rows.map((r) => toItem(r, pending.get(r.id) ?? 0));
  }

  async item(skuOrId: string): Promise<StockItemDto | null> {
    const all = await this.items();
    const key = skuOrId.trim().toLowerCase();
    return (
      all.find((i) => i.sku === key || i.id === skuOrId) ??
      all.find((i) => i.sku === skuOf(skuOrId)) ??
      all.find((i) => i.name.toLowerCase() === key) ??
      null
    );
  }

  /** Creates the item, or updates the one with the same sku (or name). Returns its sku. */
  async upsert(input: StockItemInput): Promise<string> {
    const tenantId = this.tenant.tenantId;
    const sku = skuOf(input.sku || input.name);
    const fields = {
      name: input.name.trim(),
      ...(input.unit !== undefined ? { unit: input.unit.trim() } : {}),
      ...(input.onHand !== undefined ? { onHand: input.onHand } : {}),
      ...(input.reorderPoint !== undefined ? { reorderPoint: input.reorderPoint } : {}),
      ...(input.targetLevel !== undefined ? { targetLevel: input.targetLevel } : {}),
      ...(input.supplier !== undefined ? { supplier: input.supplier || null } : {}),
      ...(input.supplierEmail !== undefined ? { supplierEmail: input.supplierEmail || null } : {}),
      ...(input.unitCost !== undefined ? { unitCost: input.unitCost } : {}),
      ...(input.deliveryDays !== undefined ? { deliveryDays: input.deliveryDays } : {}),
      ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
    };
    await this.prisma.db.stockItem.upsert({
      where: { tenantId_sku: { tenantId, sku } },
      create: { tenantId, sku, unit: 'piece', ...fields },
      update: { ...fields, archived: false },
    });
    return sku;
  }

  async patch(id: string, patch: StockItemPatch): Promise<boolean> {
    const { sku: _sku, ...rest } = patch;
    const data = Object.fromEntries(
      Object.entries(rest)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v]),
    );
    if (data.name === null || data.unit === null) return false;
    const r = await this.prisma.db.stockItem.updateMany({
      where: { id, tenantId: this.tenant.tenantId },
      data,
    });
    return r.count > 0;
  }

  async archive(id: string): Promise<boolean> {
    const r = await this.prisma.db.stockItem.updateMany({
      where: { id, tenantId: this.tenant.tenantId },
      data: { archived: true },
    });
    return r.count > 0;
  }

  async orders(limit = 50): Promise<PurchaseOrderDto[]> {
    const rows = await this.prisma.db.purchaseOrder.findMany({
      where: { tenantId: this.tenant.tenantId },
      include: { item: { select: { sku: true, name: true, unit: true } } },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map(toOrder);
  }

  async order(idOrReference: string): Promise<PurchaseOrderDto | null> {
    const isUuid = /^[0-9a-f-]{36}$/i.test(idOrReference);
    const row = await this.prisma.db.purchaseOrder.findFirst({
      where: {
        tenantId: this.tenant.tenantId,
        ...(isUuid ? { id: idOrReference } : { reference: idOrReference }),
      },
      include: { item: { select: { sku: true, name: true, unit: true } } },
    });
    return row ? toOrder(row) : null;
  }

  async createOrder(o: {
    id: string;
    itemId: string;
    qty: number;
    unitCost: number | null;
    currency: string;
    supplier: string;
    placedBy: string;
  }): Promise<PurchaseOrderDto> {
    const row = await this.prisma.db.purchaseOrder.create({
      data: {
        id: o.id,
        tenantId: this.tenant.tenantId,
        itemId: o.itemId,
        qty: o.qty,
        unitCost: o.unitCost,
        total: o.unitCost === null ? null : round(o.unitCost * o.qty),
        currency: o.currency,
        supplier: o.supplier,
        state: 'Placed',
        placedBy: o.placedBy,
      },
      include: { item: { select: { sku: true, name: true, unit: true } } },
    });
    return toOrder(row);
  }

  async setReceipt(
    id: string,
    reference: string,
    eta: string | null,
    link: string | null,
  ): Promise<void> {
    await this.prisma.db.purchaseOrder.updateMany({
      where: { id, tenantId: this.tenant.tenantId },
      data: { reference, eta, link },
    });
  }

  /** Marks a placed order received and adds it to stock. False if it wasn't open. */
  async receive(id: string): Promise<boolean> {
    return this.prisma.transaction(async () => {
      const tenantId = this.tenant.tenantId;
      const changed = await this.prisma.db.purchaseOrder.updateMany({
        where: { id, tenantId, state: 'Placed' },
        data: { state: 'Received', receivedAt: new Date() },
      });
      if (changed.count === 0) return false;
      const o = await this.prisma.db.purchaseOrder.findFirstOrThrow({ where: { id, tenantId } });
      await this.prisma.db.stockItem.update({
        where: { id: o.itemId },
        data: { onHand: { increment: o.qty } },
      });
      return true;
    });
  }

  async cancel(id: string): Promise<boolean> {
    const r = await this.prisma.db.purchaseOrder.updateMany({
      where: { id, tenantId: this.tenant.tenantId, state: 'Placed' },
      data: { state: 'Cancelled' },
    });
    return r.count > 0;
  }

  async memberIds(): Promise<string[]> {
    const rows = await this.prisma.db.member.findMany({
      where: { tenantId: this.tenant.tenantId },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }
}

function toItem(r: ItemRow, onOrder: number): StockItemDto {
  const onHand = r.onHand.toNumber();
  const reorderPoint = r.reorderPoint.toNumber();
  return {
    id: r.id,
    sku: r.sku,
    name: r.name,
    unit: r.unit,
    onHand,
    onOrder,
    reorderPoint,
    targetLevel: r.targetLevel.toNumber(),
    supplier: r.supplier,
    supplierEmail: r.supplierEmail,
    unitCost: num(r.unitCost),
    deliveryDays: r.deliveryDays,
    notes: r.notes,
    low: isLow({ onHand, onOrder, reorderPoint }),
    updatedAt: iso(r.updatedAt),
  };
}

function toOrder(r: OrderRow): PurchaseOrderDto {
  return {
    id: r.id,
    itemId: r.itemId,
    sku: r.item.sku,
    itemName: r.item.name,
    unit: r.item.unit,
    qty: r.qty.toNumber(),
    unitCost: num(r.unitCost),
    total: num(r.total),
    currency: r.currency,
    supplier: r.supplier,
    reference: r.reference,
    link: r.link,
    eta: r.eta,
    state: r.state as PurchaseOrderState,
    placedBy: r.placedBy,
    createdAt: iso(r.createdAt),
    receivedAt: r.receivedAt ? iso(r.receivedAt) : null,
  };
}
