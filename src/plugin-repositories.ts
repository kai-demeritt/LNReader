import { browseFilters, type BrowseFilter } from './browse-filters';
import { sourceText } from './extension-http';
import { https, installationOrigins, parseCatalog, parseIndex, type Entry, type Repository } from './extension-policy';
import { runExtension } from './extension-executor';
import { extensionManifests, forgetExtension, readExtensionStorage, replaceExtension, saveSetting, setting, writeExtensionStorage } from './reader-state';

export const externalPlugins = process.env.EXPO_PUBLIC_LNREADER_EDITION === 'community' ||
  (__DEV__ && process.env.EXPO_PUBLIC_DEV_PLUGINS === '1');
export type PluginId = string;
export type RepositoryPlugin = Entry;
export type PluginRepository = Repository;
type PluginSwitch = { key: string; label: string; initial: boolean };
export type Installed = Omit<Entry, 'inline'> & { repositoryUrl: string; switches?: PluginSwitch[]; filters?: BrowseFilter[] };

function pluginSwitches(value: unknown) {
  const switches = new Map<string, PluginSwitch>();
  if (!Array.isArray(value)) return [];
  for (const item of value.slice(0, 12)) {
    const { key, label, initial } = item ?? {};
    if (typeof key !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/.test(key) ||
        typeof label !== 'string' || !label.trim() || label.length > 100 ||
        /[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(label)) continue;
    switches.set(key, { key, label: label.trim(), initial: initial === true });
  }
  return [...switches.values()];
}

function preferences(id: string): Record<string, unknown> {
  try {
    const stored = JSON.parse(readExtensionStorage(id) ?? '{}');
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  } catch {
    return {};
  }
}

export function switchValue(id: string, option: PluginSwitch) {
  const value = preferences(id)[option.key];
  return typeof value === 'boolean' ? value : option.initial;
}

export function changePluginSwitch(id: string, key: string, value: boolean) {
  const plugin = pluginSettings().installed[id];
  if (!plugin || !permitted(plugin) || !plugin.switches?.some(option => option.key === key)) {
    throw new Error('This option is no longer available.');
  }
  writeExtensionStorage(id, JSON.stringify({ ...preferences(id), [key]: value }));
  return pluginSettings();
}
export type PluginSettings = {
  repositories: Repository[];
  enabled: string[];
  installed: Record<string, Installed>;
  blocked: string[];
  adult: boolean;
};
export const classicsRepositoryUrl =
  'https://raw.githubusercontent.com/kai-demeritt/LNReader-extensions/main/index.json';
export const officialPluginRepositoryUrl =
  'https://raw.githubusercontent.com/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json';

const indexKey = 'extensions:index-v1';
const blockedKey = 'extensions:blocked-v1';

export function pluginName(id: string, state = pluginSettings()) {
  return state.installed[id]?.name ?? 'Unknown source';
}

export function allowedContent(id: string, rating?: Entry['rating']) {
  return (rating === 'general' || setting('extensions:adult') === '1') &&
    !(JSON.parse(setting(blockedKey) ?? '[]') as string[]).includes(id);
}

export function permitted(entry: Pick<Entry, 'kind' | 'rating' | 'id'>) {
  return (entry.kind === 'catalog' || externalPlugins) && allowedContent(entry.id, entry.rating);
}

export function pluginSettings(): PluginSettings {
  const repositories: Repository[] = JSON.parse(setting(indexKey) ?? '[]');
  const installed: Record<string, Installed> = {};
  const adult = setting('extensions:adult') === '1';
  const blocked: string[] = JSON.parse(setting(blockedKey) ?? '[]');
  for (const { manifest } of extensionManifests()) {
    const entry: Installed = JSON.parse(manifest);
    if (entry.kind === 'catalog' || externalPlugins) installed[entry.id] = entry;
  }
  return {
    repositories, installed, blocked, adult,
    enabled: Object.values(installed).filter(entry =>
      (adult || entry.rating === 'general') && !blocked.includes(entry.id)).map(entry => entry.id),
  };
}

export function setAdultAccess(value: boolean) {
  saveSetting('extensions:adult', value ? '1' : '0');
  return pluginSettings();
}

export function blockPlugin(id: string, block: boolean) {
  const ids = new Set(pluginSettings().blocked);
  if (block) ids.add(id);
  else ids.delete(id);
  saveSetting(blockedKey, JSON.stringify([...ids]));
  return pluginSettings();
}

function saveRepository(repository: Repository) {
  const remaining = pluginSettings().repositories.filter(item => item.url !== repository.url);
  if (remaining.length >= 25) throw new Error('Remove a repository before adding another.');
  saveSetting(indexKey, JSON.stringify([...remaining, repository]));
  return pluginSettings();
}

export async function importPluginRepository(input: string) {
  const url = https(input);
  const index = JSON.parse(await sourceText(url, url));
  return saveRepository(parseIndex(index, url));
}

export function importLocalRepository(text: string) {
  if (text.length > 2097152) throw new Error('Choose a JSON file under 2 MB.');
  return saveRepository(parseIndex(JSON.parse(text)));
}

export function removePluginRepository(url: string) {
  saveSetting(indexKey, JSON.stringify(pluginSettings().repositories.filter(item => item.url !== url)));
  return pluginSettings();
}

export type InstallReview = { entry: Entry; additional: readonly string[] };

export async function enablePlugin(id: string, repositoryUrl: string, post = false, review?: InstallReview) {
  const lookup = () => pluginSettings().repositories.find(item => item.url === repositoryUrl)
    ?.plugins.find(item => item.id === id);
  const entry = lookup();
  if (!entry || !permitted(entry)) throw new Error('This extension is unavailable or restricted.');
  if (review && JSON.stringify(review.entry) !== JSON.stringify(entry)) {
    throw new Error('The repository changed. Review the source again.');
  }
  const origins = installationOrigins(entry, review?.additional ?? []);
  const { inline, ...manifest } = entry;
  if (origins.length) manifest.origins = origins;
  let switches: PluginSwitch[] | undefined;
  let filters: BrowseFilter[] | undefined;
  let payload: string;
  if (entry.kind === 'catalog') {
    payload = inline ?? JSON.stringify(parseCatalog(JSON.parse(await sourceText(entry.url, repositoryUrl)), entry.url));
  } else {
    payload = await sourceText(entry.url, entry.url);
    const metadata = await runExtension({ code: payload, site: entry.site, method: 'validate', args: [] });
    if (metadata && typeof metadata === 'object') {
      switches = pluginSwitches('switches' in metadata ? metadata.switches : undefined);
      filters = browseFilters('filters' in metadata ? metadata.filters : undefined);
    }
  }
  // Never replace a working installation until the complete update has passed validation.
  if (JSON.stringify(lookup()) !== JSON.stringify(entry) || !permitted(entry)) {
    throw new Error('The repository changed. Review the source again.');
  }
  if (entry.kind === 'script') manifest.allowPost = post;
  replaceExtension(id, JSON.stringify({ ...manifest, repositoryUrl, switches, filters }), payload);
  return pluginSettings();
}

export function disablePlugin(id: string) {
  forgetExtension(id);
  return pluginSettings();
}
