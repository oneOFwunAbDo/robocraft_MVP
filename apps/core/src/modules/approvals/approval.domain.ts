import { type ApprovalState, type RiskTier, SCREEN_CONFIRMED_TIERS } from '@friday/contracts';

/** Allowed transitions (domain.md §5, Approval state machine). */
export const TRANSITIONS: Readonly<Record<ApprovalState, readonly ApprovalState[]>> = {
  // Pending/Notified → Confirming: a spoken "yes" on a call the member started themselves.
  Pending: ['Notified', 'Confirming', 'Approved', 'Rejected', 'Expired'],
  Notified: ['Ringing', 'Confirming', 'Approved', 'Rejected', 'Expired'],
  Ringing: ['Notified', 'Confirming', 'Approved', 'Rejected', 'Expired'],
  Confirming: ['Approved', 'Rejected', 'Notified', 'Expired'],
  Approved: [],
  Rejected: [],
  Expired: [],
};

export const TERMINAL: readonly ApprovalState[] = ['Approved', 'Rejected', 'Expired'];
export const OPEN: readonly ApprovalState[] = ['Pending', 'Notified', 'Ringing', 'Confirming'];

/** States from which `to` can be reached. Used as the WHERE of a conditional update. */
export function sourcesOf(to: ApprovalState): ApprovalState[] {
  return (Object.keys(TRANSITIONS) as ApprovalState[]).filter((from) =>
    TRANSITIONS[from].includes(to),
  );
}

/** A spoken "yes" to these tiers moves to Confirming instead of Approved (ADR-0009). */
export const needsScreenConfirmation = (tier: RiskTier) => SCREEN_CONFIRMED_TIERS.has(tier);
