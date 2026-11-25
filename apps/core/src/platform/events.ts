/** Domain events, written to the outbox in the same transaction as the change (domain.md §5). */
export type DomainEvent =
  | { type: 'ApprovalRequested'; tenantId: string; approvalId: string }
  | {
      type: 'ApprovalDecided';
      tenantId: string;
      approvalId: string;
      state: 'Approved' | 'Rejected' | 'Expired';
    }
  | { type: 'CallMissed'; tenantId: string; callSessionId: string; approvalId: string | null }
  | { type: 'AdapterBindingChanged'; tenantId: string | null }
  | { type: 'OnboardingAnswered'; tenantId: string; memberId: string; questionId: string };

export type DomainEventType = DomainEvent['type'];
export type EventOf<K extends DomainEventType> = Extract<DomainEvent, { type: K }>;
