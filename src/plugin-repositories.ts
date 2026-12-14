import { URL } from 'react-native-url-polyfill';

import sampleManifest from '../assets/sources/plugins.min.json';
import { installPluginBundle, removePluginBundle } from './plugin-runtime';
import { saveSetting, setting } from './reader-state';
import { fetchRoyalRoadChapterCatalog } from './royal-road';
import { fetchPluginManifest, httpsUrl, parsePluginManifest, type PluginEntry, type Repository } from './sources';

export type PluginId = string;
export type RepositoryPlugin = PluginEntry & { catalogUrl?: string };
export type PluginRepository = { url: string; plugins: RepositoryPlugin[] };
export type EnabledPlugin = { id: string; name: string; site: string; version: string; repositoryUrl: string };
export type PluginSettings = {
  repositories: PluginRepository[];
  enabled: string[];
  installed?: Record<string, EnabledPlugin>;
  royalRoadCatalog?: { repositoryUrl: string; catalog: Repository };
};

export const bundledSampleRepositoryUrl = 'bundled:lnreader-samples';
export const officialPluginRepositoryUrl =
  'https://raw.githubusercontent.com/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json';

const fallbackNames: Record<string, string> = {
  'lnreader-samples': 'LNReader Samples',
  royalroad: 'Royal Road',
};

export function pluginName(id: string, state = pluginSettings()) {
  const installed = state.installed?.[id]?.name;
  if (installed) return installed;
  for (const repository of state.repositories) {
    const match = repository.plugins.find((plugin) => plugin.id === id);
    if (match) return match.name;
  }
  return fallbackNames[id] ?? id;
}

export function pluginSettings(): PluginSettings {
  const value = setting('source:plugin-repositories');
  if (value) {
    const parsed = JSON.parse(value) as PluginSettings;
    return {
      repositories: parsed.repositories ?? [],
      enabled: parsed.enabled ?? [],
      installed: parsed.installed ?? {},
      royalRoadCatalog: parsed.royalRoadCatalog,
    };
  }
  const saved = setting('source:royal-road:plugin-repository');
  if (!saved) return { repositories: [], enabled: [], installed: {} };
  const { url, version } = JSON.parse(saved) as { url: string; version: string };
  return {
    repositories: [{
      url,
      plugins: [{
        id: 'royalroad',
        name: 'Royal Road',
        site: 'https://www.royalroad.com',
        lang: 'English',
        version,
        url,
        iconUrl: url,
      }],
    }],
    enabled: [],
    installed: {},
  };
}

function readPluginRepository(url: string, entries: PluginEntry[]): PluginRepository {
  const plugins = new Map<string, RepositoryPlugin>();
  for (const entry of entries) {
    if (plugins.has(entry.id)) continue;
    const plugin: RepositoryPlugin = { ...entry };
    if (entry.id === 'royalroad' && entry.lnreaderCatalog) {
      const catalogUrl = httpsUrl(entry.lnreaderCatalog, url);
      if (new URL(catalogUrl).origin !== new URL(url).origin) {
        throw new Error('The Royal Road chapter catalog must use the plugin repository’s HTTPS origin.');
      }
      plugin.catalogUrl = catalogUrl;
    }
    plugins.set(plugin.id, plugin);
  }
  return { url, plugins: [...plugins.values()] };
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

export async function enablePlugin(id: string, repositoryUrl: string) {
  const state = pluginSettings();
  const repository = state.repositories.find(({ url }) => url === repositoryUrl);
  const plugin = repository?.plugins.find((entry) => entry.id === id);
  if (!plugin) throw new Error('Import a repository that provides this source.');

  const catalog = id === 'royalroad' && plugin.catalogUrl
    ? await fetchRoyalRoadChapterCatalog(plugin.catalogUrl)
    : undefined;

  if (repositoryUrl !== bundledSampleRepositoryUrl && !catalog) {
    await installPluginBundle(plugin.id, plugin.url);
  }

  const installed = {
    ...(state.installed ?? {}),
    [plugin.id]: {
      id: plugin.id,
      name: plugin.name,
      site: plugin.site,
      version: plugin.version,
      repositoryUrl,
    },
  };
  return updatePluginSettings({
    ...state,
    enabled: [...new Set([...state.enabled, id])],
    installed,
    royalRoadCatalog: catalog ? { repositoryUrl, catalog } : state.royalRoadCatalog,
  });
}

export function disablePlugin(id: string) {
  const state = pluginSettings();
  removePluginBundle(id);
  const installed = { ...(state.installed ?? {}) };
  delete installed[id];
  return updatePluginSettings({
    ...state,
    enabled: state.enabled.filter((value) => value !== id),
    installed,
    royalRoadCatalog: id === 'royalroad' ? undefined : state.royalRoadCatalog,
  });
}

function updatePluginSettings(state: PluginSettings) {
  saveSetting('source:plugin-repositories', JSON.stringify(state));
  return state;
}
