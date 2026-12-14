import type { PurchaseOrderDto, StockItemDto, StockItemInput } from '@friday/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { ExternalLink, Package, Pencil, Plus, Truck, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { money } from '../../components/ApprovalCard';
import { Empty, PageHeader } from '../../components/ui';
import { api } from '../../lib/api';
import { useMe } from '../_app';

export const Route = createFileRoute('/_app/stock')({ component: Stock });

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 3 });

function Stock() {
  const me = useMe().data;
  const currency = me?.tenant.currency ?? 'JOD';
  const queryClient = useQueryClient();
  const stock = useQuery({ queryKey: ['inventory'], queryFn: api.inventory });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['inventory'] });
  const [editing, setEditing] = useState<StockItemDto | 'new' | null>(null);
  const [ordering, setOrdering] = useState<StockItemDto | null>(null);

  const save = useMutation({
    mutationFn: async (v: { id: string | null; input: StockItemInput }) =>
      v.id ? api.patchItem(v.id, v.input) : api.saveItems([v.input]),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.removeItem(id),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
  });
  const order = useMutation({
    mutationFn: (v: { sku: string; qty: number }) => api.orderItem(v.sku, v.qty),
    onSuccess: () => {
      setOrdering(null);
      refresh();
    },
  });
  const receive = useMutation({ mutationFn: api.receiveOrder, onSuccess: refresh });
  const cancel = useMutation({ mutationFn: api.cancelOrder, onSuccess: refresh });

  const items = stock.data?.items ?? [];
  const orders = (stock.data?.orders ?? []).filter((o) => o.state === 'Placed');
  const low = items.filter((i) => i.low).length;

  return (
    <section className="mx-auto max-w-4xl">
      <PageHeader
        title="Stock"
        sub={
          items.length === 0
            ? 'What you keep and reorder. Friday watches it and asks before ordering.'
            : `${items.length} ${items.length === 1 ? 'item' : 'items'}${low ? `, ${low} running low` : ''}.`
        }
      >
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden />
          Add item
        </button>
      </PageHeader>

      {stock.isSuccess && items.length === 0 && (
        <Empty icon={<Package className="size-5" />} title="No stock list yet">
          Add the things you reorder, or tell Friday in Chat ("we keep A, B and C") and it fills
          this in. Not every business keeps stock, and that's fine.
        </Empty>
      )}

      {items.length > 0 && (
        <ul className="surface divide-y divide-line overflow-hidden" data-testid="stock-items">
          {items.map((i) => (
            <ItemRow
              key={i.id}
              item={i}
              currency={currency}
              onEdit={() => setEditing(i)}
              onOrder={() => setOrdering(i)}
            />
          ))}
        </ul>
      )}

      {orders.length > 0 && (
        <>
          <h2 className="mt-10 mb-3 text-lg font-semibold">On the way</h2>
          <ul className="space-y-2">
            {orders.map((o) => (
              <OrderRow
                key={o.id}
                order={o}
                busy={receive.isPending || cancel.isPending}
                onReceive={() => receive.mutate(o.id)}
                onCancel={() => cancel.mutate(o.id)}
              />
            ))}
          </ul>
        </>
      )}

      {editing && (
        <ItemSheet
          item={editing === 'new' ? null : editing}
          currency={currency}
          busy={save.isPending || remove.isPending}
          error={save.error?.message ?? remove.error?.message ?? null}
          onClose={() => setEditing(null)}
          onSave={(input) => save.mutate({ id: editing === 'new' ? null : editing.id, input })}
          onRemove={editing === 'new' ? undefined : () => remove.mutate(editing.id)}
        />
      )}
      {ordering && (
        <OrderSheet
          item={ordering}
          currency={currency}
          busy={order.isPending}
          error={order.error?.message ?? null}
          onClose={() => setOrdering(null)}
          onOrder={(qty) => order.mutate({ sku: ordering.sku, qty })}
        />
      )}
    </section>
  );
}

function ItemRow({
  item: i,
  currency,
  onEdit,
  onOrder,
}: {
  item: StockItemDto;
  currency: string;
  onEdit: () => void;
  onOrder: () => void;
}) {
  const fill = i.targetLevel > 0 ? Math.min(1, (i.onHand + i.onOrder) / i.targetLevel) : null;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 md:px-5">
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium" dir="auto">
            {i.name}
          </span>
          {i.low && (
            <span className="rounded-md bg-signal px-1.5 py-0.5 text-xs font-semibold text-signal-ink">
              Low
            </span>
          )}
        </div>
        <div className="mt-0.5 truncate text-sm text-muted" dir="auto">
          {[
            i.supplier,
            i.unitCost !== null ? `${money(i.unitCost, currency)} / ${i.unit}` : null,
            i.deliveryDays !== null ? `${i.deliveryDays}d delivery` : null,
          ]
            .filter(Boolean)
            .join('  ·  ') || 'No supplier yet'}
        </div>
      </div>
      <div className="w-40 text-sm">
        <div className="tabular-nums">
          <span className="text-base font-semibold">{fmt(i.onHand)}</span>{' '}
          <span className="text-muted">{i.unit}</span>
          {i.onOrder > 0 && <span className="text-muted"> +{fmt(i.onOrder)} coming</span>}
        </div>
        {fill !== null && (
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunk" aria-hidden>
            <div
              className={`h-full rounded-full ${i.low ? 'bg-signal' : 'bg-accent'}`}
              style={{ width: `${Math.max(4, fill * 100)}%` }}
            />
          </div>
        )}
      </div>
      <div className="flex gap-1.5">
        <button
          type="button"
          className="btn-quiet px-3 py-2 text-sm"
          onClick={onOrder}
          aria-label={`Order ${i.name}`}
        >
          <Truck className="size-4" aria-hidden />
          Order
        </button>
        <button
          type="button"
          className="btn-quiet px-3 py-2"
          onClick={onEdit}
          aria-label={`Edit ${i.name}`}
        >
          <Pencil className="size-4" aria-hidden />
        </button>
      </div>
    </li>
  );
}

function OrderRow({
  order: o,
  busy,
  onReceive,
  onCancel,
}: {
  order: PurchaseOrderDto;
  busy: boolean;
  onReceive: () => void;
  onCancel: () => void;
}) {
  return (
    <li
      className="surface flex flex-wrap items-center gap-3 px-4 py-3"
      data-testid="purchase-order"
    >
      <div className="min-w-0 flex-1">
        <div className="font-medium" dir="auto">
          {fmt(o.qty)} {o.unit} {o.itemName}
        </div>
        <div className="text-sm text-muted" dir="auto">
          {[o.supplier, o.reference, o.eta ? `due ${o.eta}` : null, money(o.total, o.currency)]
            .filter(Boolean)
            .join('  ·  ')}
        </div>
        {o.link && (
          <a
            href={o.link}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-accent underline-offset-4 hover:underline"
          >
            See the email sent to {o.supplier}
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
      </div>
      <button
        type="button"
        className="btn-primary px-3 py-2 text-sm"
        disabled={busy}
        onClick={onReceive}
      >
        It arrived
      </button>
      <button
        type="button"
        className="btn-quiet px-3 py-2 text-sm"
        disabled={busy}
        onClick={onCancel}
      >
        Cancel
      </button>
    </li>
  );
}

/** A panel that slides up on phones and sits centred on bigger screens. */
function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center md:items-center"
      role="dialog"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 animate-fade bg-night/40"
        onClick={onClose}
      />
      <div className="relative max-h-[92dvh] w-full max-w-lg animate-rise overflow-y-auto rounded-t-3xl bg-card p-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] shadow-2xl md:rounded-3xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="press rounded-full p-2 text-muted"
            aria-label="Close"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const num = (s: string) => (s.trim() === '' ? undefined : Number(s));

function ItemSheet({
  item,
  currency,
  busy,
  error,
  onClose,
  onSave,
  onRemove,
}: {
  item: StockItemDto | null;
  currency: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (input: StockItemInput) => void;
  onRemove?: (() => void) | undefined;
}) {
  const s = (n: number | null | undefined) =>
    n === null || n === undefined || n === 0 ? '' : String(n);
  const [f, setF] = useState({
    name: item?.name ?? '',
    unit: item?.unit ?? '',
    onHand: item ? String(item.onHand) : '',
    reorderPoint: s(item?.reorderPoint),
    targetLevel: s(item?.targetLevel),
    supplier: item?.supplier ?? '',
    supplierEmail: item?.supplierEmail ?? '',
    unitCost: item?.unitCost === null || item?.unitCost === undefined ? '' : String(item.unitCost),
    deliveryDays:
      item?.deliveryDays === null || item?.deliveryDays === undefined
        ? ''
        : String(item.deliveryDays),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!f.name.trim()) return;
    onSave({
      ...(item ? { sku: item.sku } : {}),
      name: f.name.trim(),
      ...(f.unit.trim() ? { unit: f.unit.trim() } : {}),
      onHand: num(f.onHand) ?? 0,
      reorderPoint: num(f.reorderPoint) ?? 0,
      targetLevel: num(f.targetLevel) ?? 0,
      supplier: f.supplier.trim() || null,
      supplierEmail: f.supplierEmail.trim() || null,
      unitCost: num(f.unitCost) ?? null,
      deliveryDays: num(f.deliveryDays) ?? null,
    });
  };

  return (
    <Sheet title={item ? 'Edit item' : 'Add item'} onClose={onClose}>
      <form onSubmit={submit} className="grid grid-cols-2 gap-4">
        <Field label="Item name" className="col-span-2">
          <input className="field" value={f.name} onChange={set('name')} dir="auto" required />
        </Field>
        <Field label="Unit" hint="box, kg, bunch…">
          <input className="field" value={f.unit} onChange={set('unit')} dir="auto" />
        </Field>
        <Field label="On hand">
          <input className="field" inputMode="decimal" value={f.onHand} onChange={set('onHand')} />
        </Field>
        <Field label="Reorder when below">
          <input
            className="field"
            inputMode="decimal"
            value={f.reorderPoint}
            onChange={set('reorderPoint')}
          />
        </Field>
        <Field label="Refill to">
          <input
            className="field"
            inputMode="decimal"
            value={f.targetLevel}
            onChange={set('targetLevel')}
          />
        </Field>
        <Field label="Supplier">
          <input className="field" value={f.supplier} onChange={set('supplier')} dir="auto" />
        </Field>
        <Field label="Supplier email" hint="orders go here">
          <input
            className="field"
            type="email"
            inputMode="email"
            autoComplete="off"
            value={f.supplierEmail}
            onChange={set('supplierEmail')}
          />
        </Field>
        <Field label={`Price per unit (${currency})`}>
          <input
            className="field"
            inputMode="decimal"
            value={f.unitCost}
            onChange={set('unitCost')}
          />
        </Field>
        <Field label="Delivery (days)">
          <input
            className="field"
            inputMode="numeric"
            value={f.deliveryDays}
            onChange={set('deliveryDays')}
          />
        </Field>
        {error && <p className="col-span-2 text-sm text-bad">{error}</p>}
        <div className="col-span-2 mt-1 flex gap-2">
          <button type="submit" className="btn-primary flex-1" disabled={busy || !f.name.trim()}>
            Save item
          </button>
          {onRemove && (
            <button type="button" className="btn-quiet text-bad" disabled={busy} onClick={onRemove}>
              Remove
            </button>
          )}
        </div>
      </form>
    </Sheet>
  );
}

function OrderSheet({
  item,
  currency,
  busy,
  error,
  onClose,
  onOrder,
}: {
  item: StockItemDto;
  currency: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onOrder: (qty: number) => void;
}) {
  const suggested = Math.max(1, item.targetLevel - item.onHand - item.onOrder);
  const [qty, setQty] = useState(String(suggested));
  const n = Number(qty);
  const total = item.unitCost !== null && n > 0 ? money(item.unitCost * n, currency) : null;
  return (
    <Sheet title={`Order ${item.name}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (n > 0) onOrder(n);
        }}
        className="space-y-4"
      >
        <Field label={`How many (${item.unit})`}>
          <input
            className="field text-lg"
            inputMode="decimal"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </Field>
        <p className="text-sm text-muted">
          {item.supplier ? `From ${item.supplier}.` : 'No supplier set for this item.'}
          {total ? ` About ${total}.` : ''}{' '}
          {item.supplierEmail
            ? `The order is emailed to ${item.supplierEmail}. You're placing it yourself, so Friday won't ask.`
            : 'No supplier email yet: add one to the item so the order can be sent.'}
        </p>
        {error && <p className="text-sm text-bad">{error}</p>}
        <button type="submit" className="btn-primary w-full" disabled={busy || !(n > 0)}>
          Place order
        </button>
      </form>
    </Sheet>
  );
}

function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as children
    <label className={`block ${className ?? ''}`}>
      <span className="mb-1.5 flex items-baseline justify-between text-sm font-medium">
        {label}
        {hint && (
          <span aria-hidden className="text-xs font-normal text-muted">
            {hint}
          </span>
        )}
      </span>
      {children}
    </label>
  );
}
