import { URL } from 'react-native-url-polyfill';

import sampleManifest from '../assets/sources/plugins.min.json';
import { saveSetting, setting } from './reader-state';
import { fetchPluginManifest, parsePluginManifest, type PluginEntry } from './sources';

const adapters = {
  'lnreader-samples': {
    name: 'LNReader Samples',
    site: 'https://github.com/kai-demeritt/LNReader-sources',
  },
  royalroad: { name: 'Royal Road', site: 'https://www.royalroad.com' },
} as const;

export type PluginId = keyof typeof adapters;
type BundledPlugin = { id: PluginId; version: string };
type PluginRepository = { url: string; plugins: BundledPlugin[]; unsupported: number };
export type PluginSettings = { repositories: PluginRepository[]; enabled: PluginId[] };

export const bundledSampleRepositoryUrl = 'bundled:lnreader-samples';

export function pluginName(id: PluginId) {
  return adapters[id].name;
}

export function pluginSettings(): PluginSettings {
  const value = setting('source:plugin-repositories');
  if (value) return JSON.parse(value) as PluginSettings;
  const saved = setting('source:royal-road:plugin-repository');
  if (!saved) return { repositories: [], enabled: [] };
  const { url, version } = JSON.parse(saved) as { url: string; version: string };
  return { repositories: [{ url, plugins: [{ id: 'royalroad', version }], unsupported: 0 }], enabled: [] };
}

function supportedPlugin({ id, site, version }: PluginEntry): BundledPlugin | undefined {
  if (!Object.hasOwn(adapters, id)) return;
  const bundledId = id as PluginId;
  try {
    const expected = new URL(adapters[bundledId].site);
    const actual = new URL(site);
    if (actual.username || actual.password || actual.origin !== expected.origin) return;
    if (actual.pathname.replace(/\/$/, '') !== expected.pathname.replace(/\/$/, '')) return;
    return { id: bundledId, version };
  } catch {
    return undefined;
  }
}

function readPluginRepository(url: string, entries: PluginEntry[]): PluginRepository {
  const plugins = new Map<PluginId, BundledPlugin>();
  let unsupported = 0;
  for (const entry of entries) {
    const supported = supportedPlugin(entry);
    if (!supported) {
      unsupported++;
      continue;
    }
    if (plugins.has(supported.id)) throw new Error(`Duplicate plugin ID: ${supported.id}.`);
    plugins.set(supported.id, supported);
  }
  return { url, plugins: [...plugins.values()], unsupported };
}

export async function importPluginRepository(input: string) {
  const { url, plugins } = await fetchPluginManifest(input);
  return savePluginRepository(readPluginRepository(url, plugins));
}

export function importSampleRepository() {
  return savePluginRepository(readPluginRepository(bundledSampleRepositoryUrl, parsePluginManifest(sampleManifest)));
}

function savePluginRepository(repository: PluginRepository) {
  const state = pluginSettings();
  const repositories = state.repositories.filter(({ url }) => url !== repository.url);
  return updatePluginSettings({ ...state, repositories: [...repositories, repository] });
}

export function removePluginRepository(url: string) {
  const state = pluginSettings();
  return updatePluginSettings({ ...state, repositories: state.repositories.filter((repository) => repository.url !== url) });
}

export function setPluginEnabled(id: PluginId, enabled: boolean) {
  const state = pluginSettings();
  if (enabled && !state.repositories.some(({ plugins }) => plugins.some((plugin) => plugin.id === id))) {
    throw new Error('Import a repository that provides this source.');
  }
  return updatePluginSettings({
    ...state,
    enabled: enabled ? [...new Set([...state.enabled, id])] : state.enabled.filter((value) => value !== id),
  });
}

function updatePluginSettings(state: PluginSettings) {
  saveSetting('source:plugin-repositories', JSON.stringify(state));
  return state;
}
