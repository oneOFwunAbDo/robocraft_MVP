import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';

export interface TenantScope {
  readonly tenantId: string;
  readonly memberId: string | null;
}

/**
 * The tenant every query runs for (domain.md §2, multi-tenancy rules).
 * Set once per request, job or call; repositories read it instead of taking a tenant id,
 * so a query can't forget its tenant filter.
 */
@Injectable()
export class TenantContext {
  readonly #storage = new AsyncLocalStorage<TenantScope>();

  run<T>(scope: TenantScope, fn: () => T): T {
    return this.#storage.run(scope, fn);
  }

  /** Sets the scope for the rest of the current async flow (an HTTP request after the auth guard). */
  enter(scope: TenantScope): void {
    this.#storage.enterWith(scope);
  }

  get scope(): TenantScope {
    const scope = this.#storage.getStore();
    if (!scope) throw new Error('No tenant in context. Wrap the call in TenantContext.run().');
    return scope;
  }

  get tenantId(): string {
    return this.scope.tenantId;
  }

  get memberId(): string | null {
    return this.scope.memberId;
  }

  get hasScope(): boolean {
    return this.#storage.getStore() !== undefined;
  }
}
