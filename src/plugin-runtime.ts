import { fetch as download } from 'expo/fetch';
import { gcm } from '@noble/ciphers/aes.js';
import { bytesToUtf8, utf8ToBytes } from '@noble/ciphers/utils.js';
import { load as loadCheerio } from 'cheerio';
import dayjs from 'dayjs';
import { Directory, File, Paths } from 'expo-file-system';
import { Parser } from 'htmlparser2';

import { saveSetting, setting } from './reader-state';

export enum NovelStatus {
  Unknown = 'Unknown',
  Ongoing = 'Ongoing',
  Completed = 'Completed',
  Licensed = 'Licensed',
  PublishingFinished = 'Publishing Finished',
  Cancelled = 'Cancelled',
  OnHiatus = 'On Hiatus',
  STUB = 'STUB',
  Inactive = 'Inactive',
}

export enum FilterTypes {
  TextInput = 'Text',
  Picker = 'Picker',
  CheckboxGroup = 'Checkbox',
  Switch = 'Switch',
  ExcludableCheckboxGroup = 'XCheckbox',
  MultiText = 'MultiText',
}

export enum PluginError {
  Captcha = 'Captcha error, please open in webview',
  Cloudflare = 'Cloudflare is blocking requests. Try again later.',
  RateLimited = 'Too many requests (429). Please try again later.',
  NotFound = 'Content not found (404), it may have been removed from this source.',
  NovelNotFound = 'Novel not found (404), it may have been removed from this source.',
  ChapterNotFound = 'Chapter not found (404), it may have been removed from this source.',
  AuthRequired = 'Authentication required.',
  EmptyContent = 'No readable content was found.',
  InvalidResponse = 'Invalid response from source.',
  NetworkError = 'Could not reach site.',
}

export type PluginNovelItem = { path: string; name: string; cover?: string };
export type PluginChapterItem = {
  name: string;
  path: string;
  chapterNumber?: number;
  releaseTime?: string;
  page?: string;
};
export type PluginSourceNovel = PluginNovelItem & {
  genres?: string;
  summary?: string;
  author?: string;
  artist?: string;
  status?: string;
  chapters?: PluginChapterItem[];
  totalPages?: number;
};

type PluginFilter = { value?: unknown };
export type PluginInstance = {
  id: string;
  name: string;
  site: string;
  version: string;
  filters?: Record<string, PluginFilter>;
  popularNovels(
    pageNo: number,
    options?: { showLatestNovels?: boolean; filters?: Record<string, unknown> },
  ): Promise<PluginNovelItem[]>;
  searchNovels(searchTerm: string, pageNo: number): Promise<PluginNovelItem[]>;
  parseNovel(novelPath: string, page?: number): Promise<PluginSourceNovel>;
  parsePage?(novelPath: string, page: string): Promise<{ chapters: PluginChapterItem[] }>;
  parseChapter(chapterPath: string): Promise<string>;
  resolveUrl?(path: string, isNovel?: boolean): string;
};

const defaultUserAgent =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const maxBundleBytes = 2 * 1024 * 1024;
const pluginDirectory = new Directory(Paths.document, 'plugins');
const loadedPlugins = new Map<string, PluginInstance>();
const sessionData = new Map<string, Map<string, unknown>>();

function isUrlAbsolute(url: string) {
  if (!url) return false;
  if (url.startsWith('//')) return true;
  const protocol = url.indexOf('://');
  if (protocol === -1) return false;
  const dot = url.indexOf('.');
  const slash = url.indexOf('/');
  if (dot === -1 || slash === -1) return false;
  const colon = url.indexOf(':');
  if (colon > slash) return false;
  return protocol < dot;
}

function createPluginError(code: string, options?: { status?: number; message?: string; url?: string }) {
  const error = new Error(options?.message || code) as Error & { code: string; status?: number; url?: string };
  error.name = 'PluginError';
  error.code = code;
  if (options?.status !== undefined) error.status = options.status;
  if (options?.url) error.url = options.url;
  return error;
}

function httpError(status: number, message?: string, url?: string) {
  const code =
    status === 401 ? PluginError.AuthRequired
      : status === 403 || status === 503 ? PluginError.Cloudflare
      : status === 404 ? PluginError.NotFound
      : status === 429 ? PluginError.RateLimited
      : PluginError.NetworkError;
  return createPluginError(code, { status, message, url });
}

function isChallengeHtml(html: string) {
  const lower = html.slice(0, 4096).toLowerCase();
  return lower.includes('cf-browser-verification')
    || lower.includes('just a moment...')
    || lower.includes('attention required! | cloudflare')
    || lower.includes('anubis_challenge');
}

function assertNoChallenge(html: string, url?: string) {
  if (isChallengeHtml(html)) throw createPluginError(PluginError.Cloudflare, { url });
}

function checkResponse(response: Response, options?: { notFoundCode?: string; message?: string }) {
  if (response.ok) return response;
  if (response.status === 404 && options?.notFoundCode) {
    throw createPluginError(options.notFoundCode, { status: 404, message: options.message, url: response.url });
  }
  throw httpError(response.status, options?.message, response.url);
}

function isPluginError(error: unknown) {
  return error instanceof Error && error.name === 'PluginError';
}

type FetchInit = RequestInit & { headers?: Record<string, string> | Headers };

async function fetchApi(url: string, init?: FetchInit): Promise<Response> {
  const defaults: Record<string, string> = {
    Accept: '*/*',
    'Accept-Language': '*',
    'User-Agent': defaultUserAgent,
  };
  const headers = init?.headers instanceof Headers
    ? init.headers
    : { ...defaults, ...init?.headers };
  if (headers instanceof Headers && !headers.get('User-Agent')) {
    headers.set('User-Agent', defaultUserAgent);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    return await fetch(url, { ...init, headers, signal: init?.signal ?? controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url: string, init?: FetchInit): Promise<string> {
  const response = await fetchApi(url, init);
  return response.text();
}

function createStorage(pluginId: string) {
  const key = `plugin-storage:${pluginId}`;
  function readAll(): Record<string, unknown> {
    const raw = setting(key);
    if (!raw) return {};
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  function writeAll(data: Record<string, unknown>) {
    saveSetting(key, JSON.stringify(data));
  }
  return {
    get: (name: string) => readAll()[name],
    set: (name: string, value: unknown) => {
      const data = readAll();
      data[name] = value;
      writeAll(data);
    },
    delete: (name: string) => {
      const data = readAll();
      delete data[name];
      writeAll(data);
    },
    clearAll: () => writeAll({}),
    getAllKeys: () => Object.keys(readAll()),
  };
}

function createSessionStorage(pluginId: string) {
  const map = sessionData.get(pluginId) ?? new Map<string, unknown>();
  sessionData.set(pluginId, map);
  return {
    get: (name: string) => map.get(name),
    set: (name: string, value: unknown) => { map.set(name, value); },
    delete: (name: string) => { map.delete(name); },
    clearAll: () => map.clear(),
    getAllKeys: () => [...map.keys()],
  };
}

const sharedPackages: Record<string, unknown> = {
  htmlparser2: { Parser },
  cheerio: { load: loadCheerio },
  dayjs,
  urlencode: {
    encode: (str: string) => encodeURIComponent(str),
    decode: (str: string) => {
      try {
        return decodeURIComponent(str.replace(/\+/g, ' '));
      } catch {
        return str;
      }
    },
  },
  '@libs/novelStatus': { NovelStatus },
  '@libs/filterInputs': { FilterTypes },
  '@libs/isAbsoluteUrl': { isUrlAbsolute },
  '@libs/defaultCover': { defaultCover: '' },
  '@libs/pluginError': {
    PluginError,
    createPluginError,
    httpError,
    checkResponse,
    isChallengeHtml,
    assertNoChallenge,
    isPluginError,
  },
  '@libs/aes': { gcm },
  '@libs/utils': { utf8ToBytes, bytesToUtf8 },
};

export function loadPluginCode(pluginId: string, rawCode: string): PluginInstance {
  const persistentStorage = createStorage(pluginId);
  const volatileStorage = createSessionStorage(pluginId);
  const customRequire = (packageName: string) => {
    if (packageName === '@libs/storage') {
      return { storage: persistentStorage, localStorage: persistentStorage, sessionStorage: volatileStorage };
    }
    if (packageName === '@libs/fetch') {
      return {
        fetchApi,
        fetchText,
        fetchProto: async () => {
          throw new Error('Protobuf plugins are not supported in LNReader.');
        },
        fetchViaWebview: async () => {
          throw new Error('This source requires interactive WebView verification, which is not supported.');
        },
      };
    }
    if (Object.hasOwn(sharedPackages, packageName)) return sharedPackages[packageName];
    throw new Error(`Plugin dependency "${packageName}" is not available in LNReader.`);
  };

  const factory = Function(
    'require',
    'module',
    `const exports = module.exports = {};\n${rawCode}\nreturn exports.default ?? module.exports.default ?? module.exports;`,
  ) as (req: typeof customRequire, mod: { exports: Record<string, unknown> }) => PluginInstance | undefined;

  const instance = factory(customRequire, { exports: {} });
  if (
    !instance
    || typeof instance.popularNovels !== 'function'
    || typeof instance.searchNovels !== 'function'
    || typeof instance.parseNovel !== 'function'
    || typeof instance.parseChapter !== 'function'
  ) {
    throw new Error('The plugin bundle does not export a valid LNReader plugin.');
  }
  return instance;
}

function bundleFile(id: string) {
  return new File(pluginDirectory, `${encodeURIComponent(id)}.js`);
}

export function hasPluginBundle(id: string) {
  return bundleFile(id).exists;
}

export async function installPluginBundle(id: string, url: string) {
  // Keep the download on the origin shown in the confirmation dialog.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  let code: string;
  try {
    const response = await download(url, {
      redirect: 'error', credentials: 'omit', signal: controller.signal,
      headers: { 'Cache-Control': 'no-cache, no-store' },
    });
    if (!response.ok) throw new Error(`Could not download plugin (HTTP ${response.status}).`);
    if (!response.body || Number(response.headers.get('content-length')) > maxBundleBytes) {
      throw new Error('The plugin bundle is empty or too large.');
    }
    const reader = response.body.getReader();
    const bytes = new Uint8Array(maxBundleBytes);
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > maxBundleBytes) {
        controller.abort();
        throw new Error('The plugin bundle is too large.');
      }
      bytes.set(value, size);
      size += value.length;
    }
    code = new TextDecoder().decode(bytes.subarray(0, size));
    if (!code.trim()) throw new Error('The plugin bundle is empty.');
  } finally {
    clearTimeout(timer);
  }
  const instance = loadPluginCode(id, code);
  if (!pluginDirectory.exists) pluginDirectory.create({ idempotent: true, intermediates: true });
  bundleFile(id).write(code);
  loadedPlugins.set(id, instance);
  return instance;
}

export function loadInstalledPlugin(id: string): PluginInstance {
  const cached = loadedPlugins.get(id);
  if (cached) return cached;
  const file = bundleFile(id);
  if (!file.exists) throw new Error(`Plugin "${id}" is not installed. Re-enable it in Plugin repositories.`);
  const instance = loadPluginCode(id, file.textSync());
  loadedPlugins.set(id, instance);
  return instance;
}

export function removePluginBundle(id: string) {
  loadedPlugins.delete(id);
  const file = bundleFile(id);
  if (file.exists) file.delete();
}

export function defaultPluginFilters(filters?: Record<string, PluginFilter>) {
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
