import type { StandardSchemaV1 } from '@standard-schema/spec';

/**
 * Base class for errors raised by adapters and the kit.
 * `retryable` is false unless an adapter says otherwise: retrying something like
 * "place an order" after an unknown failure could do it twice.
 */
export class AdapterError extends Error {
  readonly retryable: boolean;
  constructor(message: string, options: { retryable?: boolean; cause?: unknown } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.retryable = options.retryable ?? false;
  }
}

export class TimeoutError extends AdapterError {
  constructor(method: string, ms: number) {
    super(`${method} timed out after ${ms} ms`);
  }
}

export class CircuitOpenError extends AdapterError {
  constructor(adapterId: string) {
    super(`Circuit open for adapter "${adapterId}"`);
  }
}

export class UnknownAdapterError extends Error {
  constructor(port: string, adapterId: string) {
    super(`No adapter "${adapterId}" is registered for port "${port}"`);
    this.name = 'UnknownAdapterError';
  }
}

export class NoBindingError extends Error {
  constructor(port: string, tenantId: string | null) {
    super(`No enabled binding for port "${port}" (tenant: ${tenantId ?? 'system'})`);
    this.name = 'NoBindingError';
  }
}

export class ConfigValidationError extends Error {
  readonly issues: readonly StandardSchemaV1.Issue[];
  constructor(port: string, adapterId: string, issues: readonly StandardSchemaV1.Issue[]) {
    const detail = issues
      .map(
        (i) =>
          `${i.path?.map((p) => (typeof p === 'object' ? p.key : p)).join('.') || '(root)'}: ${i.message}`,
      )
      .join('; ');
    super(`Invalid config for ${port}/${adapterId}: ${detail}`);
    this.name = 'ConfigValidationError';
    this.issues = issues;
  }
}

export class FallbackExhaustedError extends AggregateError {
  constructor(method: string, errors: unknown[]) {
    super(errors, `All ${errors.length} adapters failed for ${method}`);
    this.name = 'FallbackExhaustedError';
  }
}
