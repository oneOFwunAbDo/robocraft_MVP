import type { ApprovalDto } from '@friday/contracts';
import { Check, Clock, X } from 'lucide-react';
import { HoldButton } from './HoldButton';

const tierLabel: Record<string, string> = {
  T0_READ: 'Read only',
  T1_REVERSIBLE: 'Can be undone',
  T1_MESSAGE: 'Speaks for you',
  T2_FINANCIAL: 'Money',
  T3_LEGAL_IRREVERSIBLE: "Can't be undone",
};

const stateLabel: Record<string, string> = {
  Pending: 'Waiting for you',
  Notified: 'Waiting for you',
  Ringing: 'Calling you',
  Confirming: 'Confirm on screen',
  Approved: 'Approved',
  Rejected: 'Rejected',
  Expired: 'Expired',
};

export function money(amount: number | null, currency: string | null): string | null {
  if (amount === null) return null;
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: 3 })} ${currency ?? ''}`.trim();
}

/** Money and anything irreversible is signed with a hold, not a tap. */
const needsSignature = (a: ApprovalDto) =>
  a.riskTier === 'T2_FINANCIAL' || a.riskTier === 'T3_LEGAL_IRREVERSIBLE';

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
  const decide = confirming ? onConfirm : onDecide;
  const signed = confirming || needsSignature(approval);

  return (
    <article
      data-testid="approval"
      className={`surface relative animate-rise overflow-hidden p-5 md:p-6 ${open ? '' : 'opacity-80'}`}
    >
      {open && <span aria-hidden className="absolute inset-y-0 start-0 w-1 bg-signal" />}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="rounded-md bg-sunk px-2 py-0.5 text-xs font-medium text-muted">
          {tierLabel[approval.riskTier] ?? approval.riskTier}
        </span>
        <span
          className={`inline-flex items-center gap-1 font-medium ${
            approval.state === 'Approved'
              ? 'text-good'
              : approval.state === 'Rejected'
                ? 'text-bad'
                : open
                  ? 'text-ink'
                  : 'text-muted'
          }`}
        >
          {approval.state === 'Approved' && <Check className="size-4" aria-hidden />}
          {approval.state === 'Rejected' && <X className="size-4" aria-hidden />}
          {stateLabel[approval.state] ?? approval.state}
          <span className="sr-only"> ({approval.state})</span>
        </span>
        <span className="ms-auto inline-flex items-center gap-1 text-muted">
          <Clock className="size-3.5" aria-hidden />
          {open
            ? `until ${new Date(approval.expiresAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
            : new Date(approval.createdAt).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
        </span>
      </div>

      <p className="mt-3 text-lg leading-snug font-medium text-balance" dir="auto">
        {approval.summary}
      </p>
      {amount && (
        <p className="mt-1 text-[34px] leading-tight font-semibold tracking-tight tabular-nums">
          {amount}
        </p>
      )}
      {confirming && (
        <p className="mt-2 text-sm text-muted">
          You said yes on the call. Money only moves after you sign here.
        </p>
      )}

      {open && decide && (
        <div className="mt-5 flex flex-wrap gap-2">
          {signed ? (
            <HoldButton
              label={
                confirming ? `Confirm ${amount ?? ''}`.trim() : `Approve ${amount ?? ''}`.trim()
              }
              disabled={busy}
              onConfirm={() => decide('approve')}
            >
              Hold to sign{amount ? ` · ${amount}` : ''}
            </HoldButton>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => decide('approve')}
              className="btn-primary flex-1"
            >
              Approve
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => decide('reject')}
            className="btn-quiet px-5"
          >
            {confirming ? 'Cancel' : 'Reject'}
          </button>
        </div>
      )}
    </article>
  );
}
