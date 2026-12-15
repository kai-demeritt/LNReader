import type { PluginInstance } from './development-plugins';
export type { PluginInstance };

// Metro eliminates the development-only require from release bundles.
const runtime: typeof import('./development-plugins') | undefined =
  __DEV__ && process.env.EXPO_PUBLIC_DEV_PLUGINS === '1' ? require('./development-plugins') : undefined;

export const externalPlugins = !!runtime;

export function loadInstalledPlugin(id: string): PluginInstance {
  if (!runtime) throw new Error('External sources are unavailable in this build.');
  return runtime.loadInstalledPlugin(id);
}

export async function installPluginBundle(id: string, url: string) {
  if (!runtime) throw new Error('External sources are unavailable in this build.');
  return runtime.installPluginBundle(id, url);
}

export function removePluginBundle(id: string) {
  runtime?.removePluginBundle(id);
}

export function defaultPluginFilters(filters?: PluginInstance['filters']) {
  if (!filters) return {};
  return Object.fromEntries(
    Object.entries(filters).map(([key, entry]) => [key, { ...entry }]),
  );
}

export function resolvePluginAssetUrl(site: string | undefined, value: string | undefined) {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (!site) return undefined;
  try {
    return new URL(trimmed, site).href;
  } catch {
    return undefined;
  }
}
