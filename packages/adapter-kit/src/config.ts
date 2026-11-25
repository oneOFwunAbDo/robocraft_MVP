/** Who an adapter is resolved for. `tenantId: null` is the system default. */
export interface Scope {
  readonly tenantId: string | null;
}
export const SYSTEM_SCOPE: Scope = Object.freeze({ tenantId: null });

/** One row of `adapter_bindings` (adapters.md §5), after secrets are resolved. */
export interface Binding {
  readonly adapterId: string;
  readonly config: unknown;
  /** Lower runs first in a fallback chain. */
  readonly priority: number;
  readonly enabled: boolean;
}

export interface BindingInput {
  readonly adapterId: string;
  readonly config?: unknown;
  readonly priority?: number;
  readonly enabled?: boolean;
}

export interface ConfigSource {
  /** The bindings this source knows for a port and scope. Empty if it has nothing to say. */
  bindingsFor(port: string, scope: Scope): Promise<readonly Binding[]>;
}

const toBinding = (b: BindingInput): Binding => ({
  adapterId: b.adapterId,
  config: b.config ?? {},
  priority: b.priority ?? 0,
  enabled: b.enabled ?? true,
});

/** Bindings held in memory. Tenant entries replace the system entries for that tenant. */
export function staticConfigSource(spec: {
  system?: Readonly<Record<string, readonly BindingInput[]>>;
  tenants?: Readonly<Record<string, Readonly<Record<string, readonly BindingInput[]>>>>;
}): ConfigSource {
  return {
    async bindingsFor(port, scope) {
      const tenant = scope.tenantId === null ? undefined : spec.tenants?.[scope.tenantId]?.[port];
      return (tenant ?? spec.system?.[port] ?? []).map(toBinding);
    },
  };
}

/**
 * System bindings from environment variables, one adapter per port:
 *   FRIDAY__TTS__ADAPTER=cartesia
 *   FRIDAY__TTS__VOICE_ID=abc        → config { voiceId: "abc" }
 * Values are strings: adapters should use `z.coerce` for numbers and booleans.
 * A port id like "app-update" becomes APP_UPDATE.
 */
export function envConfigSource(
  env: Readonly<Record<string, string | undefined>> = process.env,
  prefix = 'FRIDAY',
): ConfigSource {
  return {
    async bindingsFor(port) {
      const base = `${prefix}__${port.toUpperCase().replaceAll('-', '_')}__`;
      const adapterId = env[`${base}ADAPTER`];
      if (!adapterId) return [];
      const config: Record<string, string> = {};
      for (const [key, value] of Object.entries(env)) {
        if (value === undefined || !key.startsWith(base) || key === `${base}ADAPTER`) continue;
        config[camelCase(key.slice(base.length))] = value;
      }
      return [toBinding({ adapterId, config })];
    },
  };
}

/**
 * Layers sources from least to most specific: plugin defaults → environment → tenant overrides.
 * The most specific layer that has bindings for the port decides which adapters run.
 * Each chosen binding's config is deep-merged over the same adapter's config from earlier layers,
 * so a tenant can change one field (a voice id) and inherit the rest (the API key).
 */
export function layeredConfigSource(layers: readonly ConfigSource[]): ConfigSource {
  return {
    async bindingsFor(port, scope) {
      const results = await Promise.all(layers.map((l) => l.bindingsFor(port, scope)));
      let winner = -1;
      for (let i = results.length - 1; i >= 0; i--) {
        if ((results[i] ?? []).length > 0) {
          winner = i;
          break;
        }
      }
      if (winner < 0) return [];
      return (results[winner] ?? []).map((binding) => {
        let config: unknown = {};
        for (let i = 0; i <= winner; i++) {
          const same = results[i]?.find((b) => b.adapterId === binding.adapterId);
          if (same) config = deepMerge(config, same.config);
        }
        return { ...binding, config };
      });
    },
  };
}

function camelCase(key: string): string {
  return key.toLowerCase().replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
}

export function deepMerge(base: unknown, override: unknown): unknown {
  if (!isPlainObject(base) || !isPlainObject(override))
    return override === undefined ? base : override;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(override)) out[k] = deepMerge(base[k], v);
  return out;
}
