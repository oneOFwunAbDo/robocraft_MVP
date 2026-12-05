import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { Logger } from './logger.js';
import type { PortToken } from './port.js';

export interface AdapterContext {
  readonly logger: Logger;
  /** null for system-wide instances. */
  readonly tenantId: string | null;
  /** Resolves another port for the same scope, for adapters built on other ports (ring → push). */
  resolve<T extends object>(port: PortToken<T>): Promise<T>;
}

export type Health =
  | { readonly status: 'up'; readonly latencyMs?: number }
  | { readonly status: 'down'; readonly reason: string };

/** Creates instances of one vendor's implementation of a port. */
export interface AdapterFactory<T extends object, C = unknown> {
  readonly port: PortToken<T>;
  readonly id: string;
  readonly configSchema: StandardSchemaV1<unknown, C>;
  create(config: C, ctx: AdapterContext): T | Promise<T>;
  healthCheck?(instance: T): Promise<Health>;
  /**
   * false skips the standard decorators (timeout, retry, circuit breaker). For local, interactive
   * adapters such as a browser or the desktop: their calls are long, and a failure is about a
   * page or a window, not an outage of the adapter.
   */
  readonly decorate?: false;
  dispose?(instance: T): void | Promise<void>;
}

// biome-ignore lint/suspicious/noExplicitAny: registry stores factories of every config type
export type AnyAdapterFactory = AdapterFactory<object, any>;

export function defineAdapter<T extends object, C>(
  factory: AdapterFactory<T, C>,
): AdapterFactory<T, C> {
  return Object.freeze(factory);
}
