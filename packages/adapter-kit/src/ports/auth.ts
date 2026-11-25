import { definePort } from '../port.js';

export interface AuthIdentity {
  /** Stable user id from the identity provider. */
  readonly userId: string;
  /** The organisation the user is acting in. Organisations map to tenants. */
  readonly orgId: string;
  readonly orgName?: string;
  readonly orgRole?: 'owner' | 'manager' | 'staff';
  readonly name?: string;
}

/** Contract: an invalid or expired token is `null`, not an exception. */
export interface AuthPort {
  verify(bearerToken: string): Promise<AuthIdentity | null>;
}
export const AuthPort = definePort<AuthPort>('auth');
