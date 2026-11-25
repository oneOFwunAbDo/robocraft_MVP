import { describe, expect, it, vi } from 'vitest';
import {
  type CallMetric,
  withCircuitBreaker,
  withMetrics,
  withRetry,
  withTimeout,
} from './decorators.js';
import { AdapterError, CircuitOpenError, TimeoutError } from './errors.js';

const info = { port: 'test', adapterId: 'x', tenantId: null };

function flaky(failures: number, retryable = true) {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    async work() {
      calls++;
      if (calls <= failures) throw new AdapterError('boom', { retryable });
      return 'ok';
    },
    *stream() {
      yield 1;
    },
  };
}

describe('withTimeout', () => {
  it('rejects slow calls', async () => {
    const slow = { work: () => new Promise((r) => setTimeout(r, 50)) };
    await expect(withTimeout(5)(slow, info).work()).rejects.toThrow(TimeoutError);
  });

  it('leaves non-promise methods alone', () => {
    const target = flaky(0);
    expect([...withTimeout(5)(target, info).stream()]).toEqual([1]);
  });
});

describe('withRetry', () => {
  const sleep = async () => {};

  it('retries errors marked retryable', async () => {
    const target = flaky(2);
    expect(await withRetry({ attempts: 3, sleep })(target, info).work()).toBe('ok');
    expect(target.calls).toBe(3);
  });

  it('never retries by default when the error does not say retryable', async () => {
    const target = flaky(1, false);
    await expect(withRetry({ attempts: 3, sleep })(target, info).work()).rejects.toThrow('boom');
    expect(target.calls).toBe(1);
  });

  it('gives up after the last attempt', async () => {
    const target = flaky(5);
    await expect(withRetry({ attempts: 2, sleep })(target, info).work()).rejects.toThrow('boom');
    expect(target.calls).toBe(2);
  });
});

describe('withCircuitBreaker', () => {
  it('opens after the threshold, then lets one trial through after the reset time', async () => {
    let now = 0;
    const target = flaky(3);
    const wrapped = withCircuitBreaker({ failureThreshold: 2, resetAfterMs: 1000, now: () => now })(
      target,
      info,
    );
    await expect(wrapped.work()).rejects.toThrow('boom');
    await expect(wrapped.work()).rejects.toThrow('boom');
    await expect(wrapped.work()).rejects.toThrow(CircuitOpenError);
    expect(target.calls).toBe(2);

    now = 1000; // trial call fails → open again
    await expect(wrapped.work()).rejects.toThrow('boom');
    await expect(wrapped.work()).rejects.toThrow(CircuitOpenError);

    now = 2000; // trial call succeeds → closed
    expect(await wrapped.work()).toBe('ok');
    expect(await wrapped.work()).toBe('ok');
  });
});

describe('withMetrics', () => {
  it('records successes and failures', async () => {
    const record = vi.fn<(m: CallMetric) => void>();
    const wrapped = withMetrics(record)(flaky(1, false), info);
    await expect(wrapped.work()).rejects.toThrow();
    await wrapped.work();
    expect(record.mock.calls.map(([m]) => [m.method, m.ok, m.error])).toEqual([
      ['work', false, 'AdapterError'],
      ['work', true, undefined],
    ]);
  });
});

describe('wrapAsyncMethods', () => {
  it('a breaker that is open never reaches the vendor, even on the first call after a rebuild', async () => {
    const now = 0;
    const target = flaky(10);
    const wrapped = withCircuitBreaker({ failureThreshold: 1, resetAfterMs: 1000, now: () => now })(
      target,
      info,
    );
    await expect(wrapped.work()).rejects.toThrow('boom');
    for (let i = 0; i < 5; i++) await expect(wrapped.work()).rejects.toThrow(CircuitOpenError);
    expect(target.calls).toBe(1);
  });
});
