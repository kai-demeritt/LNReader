import { strFromU8 } from 'fflate';
import { URL } from 'react-native-url-polyfill';
import { maxEpubBytes, openEpub } from './epub';
import { readKavitaChapter, resolveKavitaNovel } from './kavita';
import {
  defaultPluginFilters, loadInstalledPlugin, type PluginInstance, resolvePluginAssetUrl,
} from './plugin-runtime';

export type Chapter = { id: string; title: string; url?: string; kavitaFile?: { id: number; index?: number } };
export type Novel = {
  id: string; title: string; author?: string; cover?: string; summary?: string;
  source: string; epub?: string; kavita?: { server: string; seriesId: number; bookId?: number }; chapters: Chapter[];
  royalRoad?: { fictionId: string; url: string };
  plugin?: { id: string; path: string };
};
export type Repository = { url: string; name: string; novels: Novel[] };
export type Source = {
  search(query: string): Promise<Novel[]>;
  details(novel: Novel): Promise<Novel>;
  chapter(novel: Novel, chapter: Chapter): Promise<string>;
};

const maxTextBytes = 1024 * 1024;

export function httpsUrl(value: string, base?: string) {
  const url = new URL(value, base);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Sources must use HTTPS.');
  url.hash = '';
  return url.href;
}

export async function request(url: string, maxBytes: number, sameOrigin = false, signal?: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, 20_000);
  try {
    const response = await fetch(httpsUrl(url), {
      signal: controller.signal, credentials: 'omit', headers: { 'Cache-Control': 'no-cache, no-store' },
    });
    if (!response.ok) throw new Error(`Source returned HTTP ${response.status}.`);
    if (response.url && new URL(httpsUrl(response.url)).origin !== new URL(url).origin && sameOrigin) {
      throw new Error('The source redirected to a different host.');
    }
    if (Number(response.headers.get('content-length')) > maxBytes) throw new Error('The source file is too large.');
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > maxBytes) throw new Error('The source file is too large.');
    return new Uint8Array(bytes);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

function textHtml(text: string) {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return escaped.trim().split(/\n\s*\n/).map((paragraph) => `<p>${paragraph.replace(/\r?\n/g, '<br>')}</p>`).join('');
}

type ObjectData = Record<string, unknown>;

function object(value: unknown): ObjectData {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid catalog entry.');
  return value as ObjectData;
}

function field(value: unknown, name: string, max = 300) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`Invalid ${name} in catalog.`);
  return value.trim();
}

function optional(value: unknown, name: string, max?: number) {
  return value == null ? undefined : field(value, name, max);
}

export type PluginEntry = {
  id: string;
  name: string;
  site: string;
  lang: string;
  version: string;
  url: string;
  iconUrl: string;
  lnreaderCatalog?: string;
};

export function parsePluginManifest(manifest: unknown): PluginEntry[] {
  if (!Array.isArray(manifest)) throw new Error('Expected an LNReader plugins.min.json repository.');
  return manifest.map((entry: unknown): PluginEntry => {
    const plugin = object(entry);
    return {
      id: field(plugin.id, 'plugin ID'),
      name: field(plugin.name, 'plugin name'),
      site: field(plugin.site, 'plugin site', 2048),
      lang: field(plugin.lang, 'plugin language'),
      version: field(plugin.version, 'plugin version'),
      url: httpsUrl(field(plugin.url, 'plugin bundle URL', 2048)),
      iconUrl: httpsUrl(field(plugin.iconUrl, 'plugin icon URL', 2048)),
      lnreaderCatalog: optional(plugin.lnreaderCatalog, 'chapter catalog URL', 2048),
    };
  });
}

export async function fetchPluginManifest(input: string) {
  const url = httpsUrl(input.trim());
  const data: unknown = JSON.parse(strFromU8(await request(url, maxTextBytes, true)));
  return { url, plugins: parsePluginManifest(data) };
}

export async function fetchRepository(input: string): Promise<Repository> {
  const url = httpsUrl(input.trim());
  const origin = new URL(url).origin;
  function asset(raw: unknown) {
    const resolved = httpsUrl(field(raw, 'file URL', 2048), url);
    if (new URL(resolved).origin !== origin) throw new Error('Catalog files must use the repository host.');
    return resolved;
  }
  const manifest = object(JSON.parse(strFromU8(await request(url, maxTextBytes, true))));
  if (manifest.version !== 1 || !Array.isArray(manifest.books) || manifest.books.length > 500) {
    throw new Error('Expected a version 1 LNReader catalog with up to 500 books.');
  }
  const name = field(manifest.name, 'repository name');
  const ids = new Set<string>();
  const novels = manifest.books.map((entry: unknown): Novel => {
    const book = object(entry);
    const id = `online:${encodeURIComponent(url)}:${encodeURIComponent(field(book.id, 'book ID'))}`;
    if (ids.has(id)) throw new Error('Duplicate book ID in catalog.');
    ids.add(id);
    if (!Array.isArray(book.chapters) || !book.chapters.length || book.chapters.length > 2000) {
      throw new Error('Books must contain between 1 and 2,000 chapter entries.');
    }
    const chapterIds = new Set<string>();
    const chapters = book.chapters.map((entry: unknown): Chapter => {
      const chapter = object(entry);
      const id = field(chapter.id, 'chapter ID');
      if (chapterIds.has(id)) throw new Error('Duplicate chapter ID in catalog.');
      chapterIds.add(id);
      return { id, title: field(chapter.title, 'chapter title'), url: asset(chapter.url) };
    });
    return { id, source: name, title: field(book.title, 'book title'), author: optional(book.author, 'author'),
      summary: optional(book.summary, 'summary', 10000), cover: book.cover == null ? undefined : asset(book.cover), chapters };
  });
  return { url, name, novels };
}

const gutenberg = [
  [84, 'Frankenstein', 'Mary Shelley'],
  [345, 'Dracula', 'Bram Stoker'],
  [43, 'The Strange Case of Dr. Jekyll and Mr. Hyde', 'Robert Louis Stevenson'],
  [36, 'The War of the Worlds', 'H. G. Wells'],
  [35, 'The Time Machine', 'H. G. Wells'],
  [103, 'Around the World in Eighty Days', 'Jules Verne'],
  [1661, 'The Adventures of Sherlock Holmes', 'Arthur Conan Doyle'],
  [1342, 'Pride and Prejudice', 'Jane Austen'],
  [11, 'Alice’s Adventures in Wonderland', 'Lewis Carroll'],
  [174, 'The Picture of Dorian Gray', 'Oscar Wilde'],
] as const;

function matches(novel: Novel, query: string) {
  return `${novel.title} ${novel.author ?? ''}`.toLowerCase().includes(query.trim().toLowerCase());
}

let archive: { url: string; signal?: AbortSignal; epub: Promise<ReturnType<typeof openEpub>> } | undefined;

function openArchive(url: string, signal?: AbortSignal) {
  if (archive?.url === url && (!archive.signal || (archive.signal === signal && !signal.aborted))) return archive.epub;
  const epub = request(url, maxEpubBytes, true, signal).then(openEpub).then((content) => {
    if (archive?.epub === epub) archive.signal = undefined;
    return content;
  }).catch((cause) => {
    if (archive?.epub === epub) archive = undefined;
    throw cause;
  });
  archive = { url, signal, epub };
  return epub;
}

export const gutenbergSource: Source = {
  async search(query) {
    return gutenberg.map(([id, title, author]): Novel => ({
      id: `online:gutenberg:${id}`, title, author, source: 'Project Gutenberg',
      epub: `https://www.gutenberg.org/cache/epub/${id}/pg${id}-images.epub`, chapters: [],
    })).filter((novel) => matches(novel, query));
  },
  async details(novel) {
    if (!novel.epub) throw new Error('Missing EPUB address.');
    const epub = await openArchive(novel.epub);
    return { ...novel, cover: epub.cover, summary: epub.summary,
      chapters: Array.from({ length: epub.count }, (_, index) => ({ id: String(index), title: `Chapter ${index + 1}` })) };
  },
  async chapter(novel, chapter) {
    if (!novel.epub) throw new Error('Missing EPUB address.');
    const epub = await openArchive(novel.epub);
    return epub.chapterBody(Number(chapter.id));
  },
};

export function catalogSource(repository: Repository): Source {
  return {
    async search(query) { return repository.novels.filter((novel) => matches(novel, query)); },
    async details(novel) { return novel; },
    chapter: fetchNovelChapter,
  };
}

// These modules ship with the app. Repository entries can also load dynamically from downloaded bundles.
const bundledReadingPlugins: Record<string, PluginInstance> = {
  'lnreader-samples': require('./bundled-plugins/lnreader-samples.js').default as PluginInstance,
};

function resolvePluginInstance(id: string): PluginInstance {
  return bundledReadingPlugins[id] ?? loadInstalledPlugin(id);
}

export function pluginSource(id: string): Source {
  return {
    async search(query) {
      const plugin = resolvePluginInstance(id);
      const search = query.trim();
      const items = search
        ? await plugin.searchNovels(search, 1)
        : await plugin.popularNovels(1, { showLatestNovels: false, filters: defaultPluginFilters(plugin.filters) });
      return items.map(({ path, name, cover }): Novel => ({
        id: `online:${id}:${encodeURIComponent(path)}`,
        title: name,
        cover: resolvePluginAssetUrl(plugin.site, cover),
        source: plugin.name,
        chapters: [],
        plugin: { id, path },
      }));
    },
    async details(novel) {
      if (!novel.plugin) throw new Error('Missing plugin book path.');
      const plugin = resolvePluginInstance(id);
      const parsed = await plugin.parseNovel(novel.plugin.path);
      let chapterItems = parsed.chapters ?? [];
      if (!chapterItems.length && plugin.parsePage && parsed.totalPages && parsed.totalPages > 0) {
        const pageResult = await plugin.parsePage(novel.plugin.path, '1');
        chapterItems = pageResult.chapters ?? [];
      }
      return {
        ...novel,
        author: parsed.author,
        cover: resolvePluginAssetUrl(plugin.site, parsed.cover) ?? novel.cover,
        summary: parsed.summary,
        chapters: chapterItems.map(({ name, path }) => ({ id: path, title: name })),
      };
    },
    async chapter(_, chapter) {
      const plugin = resolvePluginInstance(id);
      const body = await plugin.parseChapter(chapter.id);
      if (!body.trim()) throw new Error('The source returned an empty chapter.');
      return body;
    },
  };
}

export function resolveNovel(novel: Novel) {
  if (novel.chapters.length) return Promise.resolve(novel);
  if (novel.kavita) return resolveKavitaNovel(novel);
  if (novel.plugin) return pluginSource(novel.plugin.id).details(novel);
  return novel.epub ? gutenbergSource.details(novel) : Promise.resolve(novel);
}

export async function fetchNovelChapter(novel: Novel, chapter: Chapter, signal?: AbortSignal) {
  if (novel.plugin) return pluginSource(novel.plugin.id).chapter(novel, chapter);
  if (novel.royalRoad) throw new Error('Connect a Royal Road chapter catalog to read in LNReader.');
  if (novel.kavita) return readKavitaChapter(novel, chapter, signal);
  if (novel.epub) return (await openArchive(novel.epub, signal)).chapterBody(Number(chapter.id));
  if (!chapter.url) throw new Error('Missing chapter address.');
  const text = strFromU8(await request(chapter.url, maxTextBytes, true, signal));
  if (!text.trim()) throw new Error('The source returned an empty chapter.');
  return textHtml(text);
}
