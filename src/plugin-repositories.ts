import sampleManifest from '../assets/sources/plugins.min.json';
import { externalPlugins, installPluginBundle, removePluginBundle } from './plugin-runtime';
import { saveSetting, setting } from './reader-state';
import { fetchPluginManifest, parsePluginManifest, type PluginEntry } from './sources';

export type PluginId = string;
export type RepositoryPlugin = PluginEntry;
export type PluginRepository = { url: string; plugins: RepositoryPlugin[] };
export type EnabledPlugin = { id: string; name: string; site: string; version: string; repositoryUrl: string };
export type PluginSettings = {
  repositories: PluginRepository[];
  enabled: string[];
  installed?: Record<string, EnabledPlugin>;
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
  if (!externalPlugins) {
    return {
      repositories: [],
      enabled: setting('source:bundled-sample') === '1' ? ['lnreader-samples'] : [],
    };
  }
  const value = setting('source:plugin-repositories');
  if (value) {
    const parsed = JSON.parse(value) as PluginSettings;
    return {
      repositories: parsed.repositories ?? [],
      enabled: parsed.enabled ?? [],
      installed: parsed.installed ?? {},
    };
  }
  return { repositories: [], enabled: [], installed: {} };
}

function readPluginRepository(url: string, entries: PluginEntry[]): PluginRepository {
  const plugins = new Map<string, RepositoryPlugin>();
  for (const entry of entries) {
    if (plugins.has(entry.id)) continue;
    plugins.set(entry.id, { ...entry });
  }
  return { url, plugins: [...plugins.values()] };
}

export async function importPluginRepository(input: string) {
  if (!externalPlugins) throw new Error('Repository imports are disabled.');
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

export async function enablePlugin(id: string, repositoryUrl: string) {
  let state = pluginSettings();
  if (id === 'lnreader-samples' && repositoryUrl === bundledSampleRepositoryUrl) {
    if (!externalPlugins) {
      saveSetting('source:bundled-sample', '1');
      return pluginSettings();
    }
    state = importSampleRepository();
  }
  const repository = state.repositories.find(({ url }) => url === repositoryUrl);
  const plugin = repository?.plugins.find((entry) => entry.id === id);
  if (!plugin) throw new Error('Import a repository that provides this source.');

  if (repositoryUrl !== bundledSampleRepositoryUrl) {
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
  });
}

export function disablePlugin(id: string) {
  const state = pluginSettings();
  if (!externalPlugins) {
    if (id === 'lnreader-samples') saveSetting('source:bundled-sample', '0');
    return pluginSettings();
  }
  removePluginBundle(id);
  const installed = { ...(state.installed ?? {}) };
  delete installed[id];
  return updatePluginSettings({
    ...state,
    enabled: state.enabled.filter((value) => value !== id),
    installed,
  });
}

function updatePluginSettings(state: PluginSettings) {
  saveSetting('source:plugin-repositories', JSON.stringify(state));
  return state;
}
