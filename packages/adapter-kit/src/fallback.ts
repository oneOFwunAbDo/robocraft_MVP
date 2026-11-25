import { FallbackExhaustedError } from './errors.js';

export interface FallbackMember<T> {
  readonly adapterId: string;
  readonly instance: T;
}

/**
 * Composite adapter: implements the port over an ordered list of adapters
 * (adapters.md §2). An async call that fails moves on to the next adapter.
 * Calls that don't return a promise (sync values, streams) go to the first adapter only.
 */
export function fallbackOf<T extends object>(
  members: readonly FallbackMember<T>[],
  onFallback?: (event: { method: string; failed: string; next: string; error: unknown }) => void,
): T {
  const [primary] = members;
  if (!primary) throw new Error('fallbackOf needs at least one adapter');
  if (members.length === 1) return primary.instance;
  return new Proxy(primary.instance, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== 'function' || prop === 'constructor') return value;
      const method = String(prop);
      return (...args: unknown[]) => {
        const first: unknown = value.apply(target, args);
        if (!(first instanceof Promise)) return first;
        return (async () => {
          const errors: unknown[] = [];
          for (let i = 0; i < members.length; i++) {
            const member = members[i] as FallbackMember<T>;
            try {
              if (i === 0) return await first;
              const fn = Reflect.get(member.instance, prop) as (...a: unknown[]) => unknown;
              return await fn.apply(member.instance, args);
            } catch (error) {
              errors.push(error);
              const next = members[i + 1];
              if (next)
                onFallback?.({ method, failed: member.adapterId, next: next.adapterId, error });
            }
          }
          throw new FallbackExhaustedError(method, errors);
        })();
      };
    },
  });
}
