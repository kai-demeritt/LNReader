import { URL } from 'react-native-url-polyfill';

import sampleManifest from '../assets/sources/plugins.min.json';
import { saveSetting, setting } from './reader-state';
import { fetchRoyalRoadChapterCatalog } from './royal-road';
import { fetchPluginManifest, httpsUrl, parsePluginManifest, type PluginEntry, type Repository } from './sources';

const adapters = {
  'lnreader-samples': {
    name: 'LNReader Samples',
    site: 'https://github.com/kai-demeritt/LNReader-sources',
  },
  royalroad: { name: 'Royal Road', site: 'https://www.royalroad.com' },
} as const;

export type PluginId = keyof typeof adapters;
type BundledPlugin = { id: PluginId; version: string; catalogUrl?: string };
type PluginRepository = { url: string; plugins: BundledPlugin[]; unsupported: number };
export type PluginSettings = {
  repositories: PluginRepository[];
  enabled: PluginId[];
  royalRoadCatalog?: { repositoryUrl: string; catalog: Repository };
};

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
    if (supported.id === 'royalroad' && entry.lnreaderCatalog) {
      const catalogUrl = httpsUrl(entry.lnreaderCatalog, url);
      if (new URL(catalogUrl).origin !== new URL(url).origin) {
        throw new Error('The Royal Road chapter catalog must use the plugin repository’s HTTPS origin.');
      }
      supported.catalogUrl = catalogUrl;
    }
    plugins.set(supported.id, supported);
  }
  return { url, plugins: [...plugins.values()], unsupported };
}

export async function importPluginRepository(input: string) {
  const { url, plugins } = await fetchPluginManifest(input);
  const repository = readPluginRepository(url, plugins);
  const existing = pluginSettings().royalRoadCatalog;
  if (existing?.repositoryUrl !== url) return savePluginRepository(repository);

  const catalogUrl = repository.plugins.find(({ id }) => id === 'royalroad')?.catalogUrl;
  const catalog = catalogUrl && await fetchRoyalRoadChapterCatalog(catalogUrl);
  return savePluginRepository(repository, { royalRoadCatalog: catalog ? { repositoryUrl: url, catalog } : undefined });
}

export function importSampleRepository() {
  return savePluginRepository(readPluginRepository(bundledSampleRepositoryUrl, parsePluginManifest(sampleManifest)));
}

function savePluginRepository(repository: PluginRepository, changes?: Pick<PluginSettings, 'royalRoadCatalog'>) {
  const state = pluginSettings();
  const repositories = state.repositories.filter(({ url }) => url !== repository.url);
  return updatePluginSettings({ ...state, ...changes, repositories: [...repositories, repository] });
}

export function removePluginRepository(url: string) {
  const state = pluginSettings();
  return updatePluginSettings({ ...state, repositories: state.repositories.filter((repository) => repository.url !== url) });
}

export async function enablePlugin(id: PluginId, repositoryUrl: string) {
  const repository = pluginSettings().repositories.find(({ url }) => url === repositoryUrl);
  const plugin = repository?.plugins.find((entry) => entry.id === id);
  if (!plugin) throw new Error('Import a repository that provides this source.');

  const catalog = id === 'royalroad' && plugin.catalogUrl
    ? await fetchRoyalRoadChapterCatalog(plugin.catalogUrl)
    : undefined;
  const state = pluginSettings();
  return updatePluginSettings({
    ...state,
    enabled: [...new Set([...state.enabled, id])],
    royalRoadCatalog: catalog ? { repositoryUrl, catalog } : state.royalRoadCatalog,
  });
}

export function disablePlugin(id: PluginId) {
  const state = pluginSettings();
  return updatePluginSettings({
    ...state,
    enabled: state.enabled.filter((value) => value !== id),
    royalRoadCatalog: id === 'royalroad' ? undefined : state.royalRoadCatalog,
  });
}

function updatePluginSettings(state: PluginSettings) {
  saveSetting('source:plugin-repositories', JSON.stringify(state));
  return state;
}
