import type { ApprovalDto } from '@friday/contracts';

const tierLabel: Record<string, string> = {
  T0_READ: 'Read',
  T1_REVERSIBLE: 'Reversible',
  T2_FINANCIAL: 'Money',
  T3_LEGAL_IRREVERSIBLE: 'Legal / irreversible',
};

const stateTone: Record<string, string> = {
  Approved: 'text-good',
  Rejected: 'text-bad',
  Expired: 'text-muted',
  Confirming: 'text-brand',
  Ringing: 'text-brand',
};

export function money(amount: number | null, currency: string | null): string | null {
  if (amount === null) return null;
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: 3 })} ${currency ?? ''}`.trim();
}

export function ApprovalCard({
  approval,
  busy,
  onDecide,
  onConfirm,
}: {
  approval: ApprovalDto;
  busy?: boolean;
  onDecide?: (d: 'approve' | 'reject') => void;
  onConfirm?: (d: 'approve' | 'reject') => void;
}) {
  const open = !['Approved', 'Rejected', 'Expired'].includes(approval.state);
  const confirming = approval.state === 'Confirming';
  const amount = money(approval.amount, approval.currency);
  return (
    <article
      data-testid="approval"
      className={`rounded-2xl border bg-card p-5 shadow-sm ${confirming ? 'border-brand ring-2 ring-brand/30' : 'border-line'}`}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full border border-line px-2 py-0.5">
          {tierLabel[approval.riskTier] ?? approval.riskTier}
        </span>
        <span className={`font-medium ${stateTone[approval.state] ?? 'text-muted'}`}>
          {approval.state}
        </span>
        <span className="ms-auto text-muted">
          {open
            ? `expires ${new Date(approval.expiresAt).toLocaleString()}`
            : new Date(approval.createdAt).toLocaleString()}
        </span>
      </div>
      <p className="mt-3 text-lg leading-snug font-medium">{approval.summary}</p>
      {amount && <p className="mt-1 text-3xl font-semibold tracking-tight">{amount}</p>}
      {confirming && (
        <p className="mt-2 text-sm text-muted">
          You said yes on the call. Money only moves after you confirm here.
        </p>
      )}
      {open && (
        <div className="mt-4 flex gap-2">
          {confirming ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => onConfirm?.('approve')}
                className="flex-1 rounded-lg bg-brand px-4 py-2.5 font-medium text-brand-ink disabled:opacity-50"
              >
                Confirm {amount ?? ''}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onConfirm?.('reject')}
                className="rounded-lg border border-line px-4 py-2.5 disabled:opacity-50"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => onDecide?.('approve')}
                className="flex-1 rounded-lg bg-good px-4 py-2.5 font-medium text-white disabled:opacity-50"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onDecide?.('reject')}
                className="flex-1 rounded-lg border border-line px-4 py-2.5 disabled:opacity-50"
              >
                Reject
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
