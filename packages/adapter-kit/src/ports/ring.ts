import { definePort } from '../port.js';

export interface RingRequest {
  readonly tenantId: string;
  readonly memberId: string;
  readonly callSessionId: string;
  /** Push tokens of the member's registered devices. */
  readonly deviceTokens: readonly string[];
  /** Spoken first when the call connects. */
  readonly reason: string;
  readonly approvalId?: string;
}

export type RingResult =
  | { readonly status: 'ringing' }
  | { readonly status: 'unreachable'; readonly reason: string };

/**
 * Starts a call to a member ("Friday calls me", flows.md §3).
 * Whether the member answers arrives later as a CallSession event, not as a return value.
 */
export interface RingPort {
  ring(request: RingRequest): Promise<RingResult>;
  cancel(callSessionId: string): Promise<void>;
}
export const RingPort = definePort<RingPort>('ring');
