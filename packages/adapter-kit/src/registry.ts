import type { AdapterFactory, AnyAdapterFactory } from './adapter.js';
import { UnknownAdapterError } from './errors.js';
import type { Plugin } from './plugin.js';
import type { PortToken } from './port.js';
import type { AnyToolDefinition } from './tool.js';

/** Holds every registered factory and tool. Filled once at boot by the composition root. */
export class AdapterRegistry {
  readonly #factories = new Map<string, AnyAdapterFactory>();
  readonly #tools = new Map<string, AnyToolDefinition>();
  readonly #plugins = new Map<string, Plugin>();

  use(plugin: Plugin): this {
    if (this.#plugins.has(plugin.id))
      throw new Error(`Plugin "${plugin.id}" is already registered`);
    this.#plugins.set(plugin.id, plugin);
    for (const factory of plugin.factories ?? []) this.register(factory);
    for (const tool of plugin.tools ?? []) this.registerTool(tool);
    return this;
  }

  register(factory: AnyAdapterFactory): this {
    const key = keyOf(factory.port.id, factory.id);
    if (this.#factories.has(key)) {
      throw new Error(
        `Adapter "${factory.id}" is already registered for port "${factory.port.id}"`,
      );
    }
    this.#factories.set(key, factory);
    return this;
  }

  registerTool(tool: AnyToolDefinition): this {
    if (this.#tools.has(tool.id)) throw new Error(`Tool "${tool.id}" is already registered`);
    this.#tools.set(tool.id, tool);
    return this;
  }

  get<T extends object>(port: PortToken<T>, adapterId: string): AdapterFactory<T> {
    const factory = this.#factories.get(keyOf(port.id, adapterId));
    if (!factory) throw new UnknownAdapterError(port.id, adapterId);
    return factory as unknown as AdapterFactory<T>;
  }

  has(port: PortToken<object>, adapterId: string): boolean {
    return this.#factories.has(keyOf(port.id, adapterId));
  }

  list<T extends object>(port: PortToken<T>): AdapterFactory<T>[] {
    return [...this.#factories.values()].filter(
      (f) => f.port.id === port.id,
    ) as unknown as AdapterFactory<T>[];
  }

  tool(id: string): AnyToolDefinition | undefined {
    return this.#tools.get(id);
  }

  tools(): AnyToolDefinition[] {
    return [...this.#tools.values()];
  }

  plugins(): Plugin[] {
    return [...this.#plugins.values()];
  }
}

const keyOf = (port: string, adapterId: string) => `${port}\u0000${adapterId}`;
