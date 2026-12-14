import { definePort } from '../port.js';

/** A purchase order as Friday sends it: one item from one supplier. */
export interface SupplierOrder {
  /** Friday's own order id, so the supplier side can de-duplicate retries. */
  readonly orderId: string;
  readonly supplier: string;
  /** How to reach the supplier (an email address), if the owner recorded one. */
  readonly contact: string | null;
  /** The business placing the order, for the message's signature. */
  readonly business: string;
  readonly item: string;
  readonly unit: string;
  readonly qty: number;
  /** Price per unit as the owner recorded it, if known. */
  readonly unitPrice: number | null;
  readonly currency: string;
  /** Usual delivery time in days, if known. */
  readonly deliveryDays: number | null;
}

export interface SupplierReceipt {
  /** The supplier's reference for the order (a PO number, a WhatsApp message id, …). */
  readonly reference: string;
  /** Expected delivery date, YYYY-MM-DD. */
  readonly eta: string | null;
  /** Where the sent order can be checked (e.g. the email in a mailbox), if there is one. */
  readonly link?: string | null;
}

/**
 * Sends purchase orders to suppliers: by email, WhatsApp, a supplier portal, or (demo) nowhere.
 * The business's own stock list lives in core; this port only delivers the order.
 */
export interface SupplierPort {
  placeOrder(order: SupplierOrder): Promise<SupplierReceipt>;
}
export const SupplierPort = definePort<SupplierPort>('supplier');
