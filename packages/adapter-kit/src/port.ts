declare const portType: unique symbol;

/**
 * A capability the system needs (docs/architecture/adapters.md §1).
 * The token carries the port's interface type, so `resolver.resolve(TtsPort)` returns a `TtsPort`.
 */
export interface PortToken<T extends object> {
  readonly id: string;
  /** Type-only marker. Never set at runtime. */
  readonly [portType]?: T;
}

export function definePort<T extends object>(id: string): PortToken<T> {
  if (!/^[a-z][a-z0-9-]*$/.test(id)) {
    throw new Error(`Port id "${id}" must be lowercase kebab-case`);
  }
  return Object.freeze({ id });
}
