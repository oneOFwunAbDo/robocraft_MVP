import { z } from 'zod';

/** Schemas created by `secret()`. Used to redact config in logs, audit records and the settings UI. */
export const secretSchemas = z.registry<{ secret: true }>();

/** A config field holding a credential. Stored through SecretsPort, never logged. */
export function secret() {
  const schema = z.string().min(1);
  secretSchemas.add(schema, { secret: true });
  return schema;
}

export const REDACTED = '[redacted]';

// Wrappers that don't change what the value is. ZodArray also has unwrap(), so it must not be listed here.
const wrapperTypes = [
  z.ZodOptional,
  z.ZodNullable,
  z.ZodDefault,
  z.ZodPrefault,
  z.ZodReadonly,
  z.ZodCatch,
];

function unwrapped(schema: z.ZodType): z.ZodType {
  let current = schema;
  while (!secretSchemas.has(current) && wrapperTypes.some((W) => current instanceof W)) {
    current = (current as unknown as { unwrap(): z.ZodType }).unwrap();
  }
  return current;
}

/** Returns a copy of `value` with every field marked `secret()` replaced by "[redacted]". */
export function redact(schema: z.ZodType, value: unknown): unknown {
  const s = unwrapped(schema);
  if (secretSchemas.has(s)) return value === undefined ? undefined : REDACTED;
  if (
    s instanceof z.ZodObject &&
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
  ) {
    const shape = s.shape as Record<string, z.ZodType>;
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) {
      const field = shape[key];
      out[key] = field ? redact(field, v) : v;
    }
    return out;
  }
  if (s instanceof z.ZodArray && Array.isArray(value)) {
    return value.map((item) => redact(s.element as z.ZodType, item));
  }
  return value;
}
