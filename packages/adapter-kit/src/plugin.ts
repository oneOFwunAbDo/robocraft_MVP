import type { AnyAdapterFactory } from './adapter.js';
import type { AnyToolDefinition } from './tool.js';

/** A package that contributes adapter factories and/or agent tools (adapters.md §4). */
export interface Plugin {
  readonly id: string;
  readonly version: string;
  readonly factories?: readonly AnyAdapterFactory[];
  readonly tools?: readonly AnyToolDefinition[];
}

export function definePlugin(plugin: Plugin): Plugin {
  if (!/^[a-z][a-z0-9-]*$/.test(plugin.id)) {
    throw new Error(`Plugin id "${plugin.id}" must be lowercase kebab-case`);
  }
  return Object.freeze(plugin);
}
