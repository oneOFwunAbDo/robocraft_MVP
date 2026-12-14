import { z } from 'zod';

/** The business's stock list and purchase orders (REST shapes shared by core, web and mobile). */

const qty = z.number().min(0).max(10_000_000);
const name = z.string().trim().min(1).max(80);

export const StockItemDto = z.object({
  id: z.uuid(),
  sku: z.string(),
  name: z.string(),
  unit: z.string(),
  onHand: z.number(),
  /** Quantity ordered but not received yet. */
  onOrder: z.number(),
  reorderPoint: z.number(),
  targetLevel: z.number(),
  supplier: z.string().nullable(),
  /** Where purchase orders for this item are sent. */
  supplierEmail: z.string().nullable(),
  unitCost: z.number().nullable(),
  deliveryDays: z.number().int().nullable(),
  notes: z.string().nullable(),
  /** onHand + onOrder is below the reorder point. */
  low: z.boolean(),
  updatedAt: z.iso.datetime(),
});
export type StockItemDto = z.infer<typeof StockItemDto>;

/** Create an item, or update the one with the same sku (or, without a sku, the same name). */
export const StockItemInput = z.object({
  sku: z.string().trim().max(60).optional(),
  name,
  /** Defaults to "piece" when an item is created; left as it is when updating. */
  unit: z.string().trim().min(1).max(24).optional(),
  onHand: qty.optional(),
  reorderPoint: qty.optional(),
  targetLevel: qty.optional(),
  supplier: z.string().trim().max(80).nullable().optional(),
  supplierEmail: z
    .union([z.email().max(200), z.literal('')])
    .nullable()
    .optional(),
  unitCost: z.number().min(0).max(10_000_000).nullable().optional(),
  deliveryDays: z.number().int().min(0).max(365).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type StockItemInput = z.input<typeof StockItemInput>;

export const StockItemPatch = StockItemInput.partial();
export type StockItemPatch = z.input<typeof StockItemPatch>;

export const PurchaseOrderState = z.enum(['Placed', 'Received', 'Cancelled']);
export type PurchaseOrderState = z.infer<typeof PurchaseOrderState>;

export const PurchaseOrderDto = z.object({
  id: z.uuid(),
  itemId: z.uuid(),
  sku: z.string(),
  itemName: z.string(),
  unit: z.string(),
  qty: z.number(),
  unitCost: z.number().nullable(),
  total: z.number().nullable(),
  currency: z.string(),
  supplier: z.string(),
  reference: z.string().nullable(),
  /** Where the sent order can be checked (the email in a mailbox), if there is one. */
  link: z.string().nullable(),
  eta: z.string().nullable(),
  state: PurchaseOrderState,
  placedBy: z.string(),
  createdAt: z.iso.datetime(),
  receivedAt: z.iso.datetime().nullable(),
});
export type PurchaseOrderDto = z.infer<typeof PurchaseOrderDto>;

export const InventoryDto = z.object({
  items: z.array(StockItemDto),
  orders: z.array(PurchaseOrderDto),
});
export type InventoryDto = z.infer<typeof InventoryDto>;

/** "Red Roses (bunch)" → "red-roses-bunch". */
export function skuOf(name: string): string {
  return (
    name
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'item'
  );
}
