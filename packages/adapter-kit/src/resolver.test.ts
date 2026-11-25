import { beforeEach, describe, expect, it } from 'vitest';
import { layeredConfigSource, staticConfigSource } from './config.js';
import { withRetry } from './decorators.js';
import {
  ConfigValidationError,
  FallbackExhaustedError,
  NoBindingError,
  UnknownAdapterError,
} from './errors.js';
import { created, disposed, Greeter, makeGreeterFactory } from './greeter.fixture.js';
import { definePlugin } from './plugin.js';
import { AdapterRegistry } from './registry.js';
import { AdapterResolver } from './resolver.js';

const registry = () =>
  new AdapterRegistry().use(
    definePlugin({
      id: 'greeters',
      version: '0.0.0',
      factories: [makeGreeterFactory('a'), makeGreeterFactory('b')],
    }),
  );

beforeEach(() => {
  created.length = 0;
  disposed.length = 0;
});

describe('AdapterRegistry', () => {
  it('rejects a second adapter with the same id for a port', () => {
    expect(() => registry().register(makeGreeterFactory('a'))).toThrow(/already registered/);
  });

  it('throws UnknownAdapterError for an unregistered adapter', () => {
    expect(() => registry().get(Greeter, 'nope')).toThrow(UnknownAdapterError);
  });
});

describe('AdapterResolver', () => {
  it('builds the system adapter from config, applying schema defaults', async () => {
    const resolver = new AdapterResolver({
      registry: registry(),
      config: staticConfigSource({
        system: { greeter: [{ adapterId: 'a', config: { apiKey: 'k' } }] },
      }),
    });
    const greeter = await resolver.resolve(Greeter);
    expect(await greeter.greet('Ahmad')).toBe('Hello, Ahmad (from a)');
  });

  it('uses the tenant override, and caches per tenant', async () => {
    const resolver = new AdapterResolver({
      registry: registry(),
      config: staticConfigSource({
        system: { greeter: [{ adapterId: 'a', config: { apiKey: 'k' } }] },
        tenants: {
          t1: { greeter: [{ adapterId: 'b', config: { apiKey: 'k', greeting: 'Marhaba' } }] },
        },
      }),
    });
    expect(await (await resolver.resolve(Greeter, { tenantId: 't1' })).greet('Lina')).toBe(
      'Marhaba, Lina (from b)',
    );
    expect(await (await resolver.resolve(Greeter, { tenantId: 't2' })).greet('Omar')).toBe(
      'Hello, Omar (from a)',
    );
    await resolver.resolve(Greeter, { tenantId: 't1' });
    expect(created).toEqual(['b:t1', 'a:t2']);
  });

  it('fails with ConfigValidationError and does not cache the failure', async () => {
    const bindings: Record<string, { adapterId: string; config: object }[]> = {
      greeter: [{ adapterId: 'a', config: {} }],
    };
    const resolver = new AdapterResolver({
      registry: registry(),
      config: staticConfigSource({ system: bindings }),
    });
    await expect(resolver.resolve(Greeter)).rejects.toThrow(ConfigValidationError);
    await expect(resolver.resolve(Greeter)).rejects.toThrow(/apiKey/);
    bindings.greeter = [{ adapterId: 'a', config: { apiKey: 'fixed' } }];
    await expect(resolver.resolve(Greeter)).resolves.toBeDefined();
  });

  it('fails with NoBindingError when nothing is enabled', async () => {
    const resolver = new AdapterResolver({
      registry: registry(),
      config: staticConfigSource({
        system: { greeter: [{ adapterId: 'a', config: { apiKey: 'k' }, enabled: false }] },
      }),
    });
    await expect(resolver.resolve(Greeter)).rejects.toThrow(NoBindingError);
  });

  it('builds a fallback chain ordered by priority', async () => {
    const resolver = new AdapterResolver({
      registry: registry(),
      config: staticConfigSource({
        system: {
          greeter: [
            { adapterId: 'b', config: { apiKey: 'k' }, priority: 2 },
            { adapterId: 'a', config: { apiKey: 'k', failTimes: 1 }, priority: 1 },
          ],
        },
      }),
    });
    const greeter = await resolver.resolve(Greeter);
    expect(await greeter.greet('x')).toBe('Hello, x (from b)'); // a failed once, b answered
    expect(await greeter.greet('y')).toBe('Hello, y (from a)'); // a is back
    expect(greeter.id()).toBe('a'); // sync calls go to the primary
  });

  it('throws FallbackExhaustedError when every adapter fails', async () => {
    const resolver = new AdapterResolver({
      registry: registry(),
      config: staticConfigSource({
        system: {
          greeter: [
            { adapterId: 'a', config: { apiKey: 'k', failTimes: 9 } },
            { adapterId: 'b', config: { apiKey: 'k', failTimes: 9 }, priority: 1 },
          ],
        },
      }),
    });
    await expect((await resolver.resolve(Greeter)).greet('x')).rejects.toThrow(
      FallbackExhaustedError,
    );
  });

  it('applies decorators to each adapter', async () => {
    const resolver = new AdapterResolver({
      registry: registry(),
      config: staticConfigSource({
        system: { greeter: [{ adapterId: 'a', config: { apiKey: 'k', failTimes: 2 } }] },
      }),
      decorators: [withRetry({ attempts: 3, sleep: async () => {} })],
    });
    expect(await (await resolver.resolve(Greeter)).greet('x')).toBe('Hello, x (from a)');
  });

  it('invalidate(tenant) rebuilds only that tenant and disposes the old adapter', async () => {
    const resolver = new AdapterResolver({
      registry: registry(),
      config: staticConfigSource({
        system: { greeter: [{ adapterId: 'a', config: { apiKey: 'k' } }] },
      }),
    });
    await resolver.resolve(Greeter, { tenantId: 't1' });
    await resolver.resolve(Greeter, { tenantId: 't2' });
    await resolver.invalidate('t1');
    await resolver.resolve(Greeter, { tenantId: 't1' });
    await resolver.resolve(Greeter, { tenantId: 't2' });
    expect(created).toEqual(['a:t1', 'a:t2', 'a:t1']);
    expect(disposed).toEqual(['a']);
  });

  it('reports health for each adapter', async () => {
    const resolver = new AdapterResolver({
      registry: registry(),
      config: staticConfigSource({
        system: { greeter: [{ adapterId: 'a', config: { apiKey: 'k' } }] },
      }),
    });
    expect(await resolver.health(Greeter)).toEqual([
      { adapterId: 'a', health: { status: 'up', latencyMs: 1 } },
    ]);
  });

  it('preflight reports every broken port at once', async () => {
    const resolver = new AdapterResolver({ registry: registry(), config: staticConfigSource({}) });
    await expect(resolver.preflight([Greeter])).rejects.toThrow(/preflight failed for 1 port/);
  });

  it('validate() checks a binding without building it', async () => {
    const resolver = new AdapterResolver({ registry: registry(), config: staticConfigSource({}) });
    await expect(
      resolver.validate(Greeter, { adapterId: 'a', config: { apiKey: '' } }),
    ).rejects.toThrow(ConfigValidationError);
    expect(created).toEqual([]);
  });
});

describe('layeredConfigSource', () => {
  it('lets a tenant change one field and inherit the rest', async () => {
    const source = layeredConfigSource([
      staticConfigSource({
        system: {
          greeter: [{ adapterId: 'a', config: { greeting: 'Hi', apiKey: 'from-default' } }],
        },
      }),
      staticConfigSource({
        system: { greeter: [{ adapterId: 'a', config: { apiKey: 'from-env' } }] },
      }),
      staticConfigSource({
        tenants: { t1: { greeter: [{ adapterId: 'a', config: { greeting: 'Ahlan' } }] } },
      }),
    ]);
    expect(await source.bindingsFor('greeter', { tenantId: 't1' })).toEqual([
      {
        adapterId: 'a',
        config: { greeting: 'Ahlan', apiKey: 'from-env' },
        priority: 0,
        enabled: true,
      },
    ]);
    expect((await source.bindingsFor('greeter', { tenantId: null }))[0]?.config).toEqual({
      greeting: 'Hi',
      apiKey: 'from-env',
    });
  });

  it('switching adapter in a later layer drops the earlier adapter', async () => {
    const source = layeredConfigSource([
      staticConfigSource({ system: { greeter: [{ adapterId: 'a', config: { apiKey: 'x' } }] } }),
      staticConfigSource({
        tenants: { t1: { greeter: [{ adapterId: 'b', config: { apiKey: 'y' } }] } },
      }),
    ]);
    expect(await source.bindingsFor('greeter', { tenantId: 't1' })).toEqual([
      { adapterId: 'b', config: { apiKey: 'y' }, priority: 0, enabled: true },
    ]);
  });
});
