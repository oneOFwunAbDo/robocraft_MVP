import type { AuthIdentity, AuthPort } from '@friday/adapter-kit';

/** Accepts tokens registered with `issue()`. */
export class FakeAuth implements AuthPort {
  readonly #tokens = new Map<string, AuthIdentity>();

  issue(identity: AuthIdentity, token = `fake-${identity.orgId}-${identity.userId}`): string {
    this.#tokens.set(token, identity);
    return token;
  }

  async verify(bearerToken: string): Promise<AuthIdentity | null> {
    return this.#tokens.get(bearerToken) ?? null;
  }
}
