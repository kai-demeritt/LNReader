import { fetch } from 'expo/fetch';
import * as SecureStore from 'expo-secure-store';
import { URL } from 'react-native-url-polyfill';

import { maxEpubBytes, openEpub } from './epub';
import { saveSetting, setting } from './reader-state';
import { type Chapter, type Novel, type Source } from './sources';

const secureKey = 'lnreader.kavita.connection';
export const defaultKavitaServer = 'http://kavita.example.org';
const epubFormat = 3;
const pageSize = 80;
type Connection = { server: string; authKey: string };
type Series = { id: number; name: string; localizedName?: string; format: number };
type SearchSeries = Omit<Series, 'id'> & { seriesId: number };
type Entry = { id: number; title?: string; titleName?: string; format?: number };
type SeriesDetails = { chapters?: Entry[]; specials?: Entry[]; volumes?: { chapters?: Entry[] }[] };

async function connection(): Promise<Connection | undefined> {
  const value = await SecureStore.getItemAsync(secureKey);
  return value ? JSON.parse(value) as Connection : undefined;
}

export async function configuredKavitaServer() {
  if (setting('app:keychain-synced') !== '1') {
    // iOS Keychain survives app uninstalls; clear stale credentials on a fresh database.
    await SecureStore.deleteItemAsync(secureKey);
    saveSetting('app:keychain-synced', '1');
    return undefined;
  }
  return (await connection())?.server;
}

export async function disconnectKavita() {
  await SecureStore.deleteItemAsync(secureKey);
  archive = undefined;
}

function serverAddress(value: string) {
  const trimmed = value.trim();
  const address = new URL(trimmed === 'kavita.example.org' ? defaultKavitaServer : trimmed);
  const permitted = address.protocol === 'https:' || address.protocol === 'http:' && address.hostname === 'kavita.example.org';
  if (!permitted || address.username || address.password || address.search || address.hash) {
    throw new Error('Enter an HTTPS Kavita server address or use http://kavita.example.org.');
  }
  return address.href.replace(/\/+$/, '');
}

async function request({ server, authKey }: Connection, path: string, options: {
  body?: unknown; signal?: AbortSignal; bytes?: false;
}): Promise<unknown>;
async function request({ server, authKey }: Connection, path: string, options: {
  body?: unknown; signal?: AbortSignal; bytes: true;
}): Promise<Uint8Array>;
async function request({ server, authKey }: Connection, path: string, { body, signal, bytes = false }: {
  body?: unknown; signal?: AbortSignal; bytes?: boolean;
}) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, 20_000);
  try {
    const response = await fetch(server + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'x-api-key': authKey, Accept: bytes ? '*/*' : 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      credentials: 'omit',
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) throw new Error('Kavita rejected the Auth Key or denied access.');
    if (!response.ok) throw new Error(`Kavita returned HTTP ${response.status}.`);
    const limit = bytes ? maxEpubBytes : 8 * 1024 * 1024;
    if (Number(response.headers.get('content-length')) > limit) {
      throw new Error('The Kavita response is too large.');
    }
    if (!response.body) throw new Error('Kavita returned an empty response.');
    const reader = response.body.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > limit) {
          abort();
          throw new Error('The Kavita response is too large.');
        }
        parts.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const data = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
      data.set(part, offset);
      offset += part.length;
    }
    if (bytes) return data;
    try {
      return JSON.parse(new TextDecoder().decode(data)) as unknown;
    } catch {
      throw new Error('The address did not return a Kavita API response.');
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export async function connectKavita(address: string, key: string) {
  const server = serverAddress(address);
  const authKey = key.trim();
  if (!authKey) throw new Error('Enter a Kavita Auth Key.');
  const info = { server, authKey };
  const libraries = await request(info, '/api/Library/libraries', {});
  if (!Array.isArray(libraries)) throw new Error('The address did not return a Kavita library list.');
  await SecureStore.setItemAsync(secureKey, JSON.stringify(info));
  archive = undefined;
  return server;
}

async function requireConnection(server: string) {
  const current = await connection();
  if (!current || current.server !== server) throw new Error('Reconnect this Kavita server in Browse → Extensions.');
  return current;
}

async function searchSeries(current: Connection, query: string, signal?: AbortSignal) {
  if (query.trim()) {
    const path = `/api/Search/search?queryString=${encodeURIComponent(query.trim())}&includeChapterAndFiles=false`;
    const result = await request(current, path, { signal }) as { series?: SearchSeries[] };
    if (!Array.isArray(result?.series)) throw new Error('Kavita returned invalid search results.');
    return result.series.filter(({ seriesId }) => Number.isSafeInteger(seriesId))
      .map(({ seriesId, ...entry }) => ({ ...entry, id: seriesId }));
  }
  const result: Series[] = [];
  for (let page = 1; ; page++) {
    const list = await request(current, `/api/Series/v2?PageNumber=${page}&PageSize=${pageSize}`, {
      signal,
      body: {
        entityType: 0,
        combination: 1,
        sortOptions: { sortField: 1, isAscending: true },
        statements: [{ field: 21, comparison: 0, value: String(epubFormat) }],
      },
    });
    if (!Array.isArray(list)) throw new Error('Kavita returned an invalid series list.');
    const ids = new Set(result.map(({ id }) => id));
    const entries = (list as Series[]).filter(({ id }) => Number.isSafeInteger(id) && !ids.has(id));
    result.push(...entries);
    if (list.length < pageSize || !entries.length) return result;
  }
}

export function kavitaSource(server: string, signal?: AbortSignal): Source {
  return {
    async search(query) {
      const current = await requireConnection(server);
      const results = await searchSeries(current, query, signal);
      return results.filter(({ format, name }) => format === epubFormat && !!name).map((entry) => ({
        id: `online:kavita:${encodeURIComponent(server)}:${entry.id}`,
        source: 'Kavita', title: entry.localizedName || entry.name,
        kavita: { server, seriesId: entry.id }, chapters: [],
      }));
    },
    details: resolveKavitaNovel,
    chapter: readKavitaChapter,
  };
}

let archive: { server: string; id: number; signal?: AbortSignal; epub: Promise<ReturnType<typeof openEpub>> } | undefined;

function openArchive(current: Connection, id: number, signal?: AbortSignal) {
  if (archive?.server === current.server && archive.id === id &&
    (!archive.signal || (archive.signal === signal && !signal.aborted))) return archive.epub;
  const epub = request(current, `/api/Download/chapter?chapterId=${id}`, { bytes: true, signal }).then(openEpub).then((content) => {
    if (archive?.epub === epub) archive.signal = undefined;
    return content;
  }).catch((error) => {
    if (archive?.epub === epub) archive = undefined;
    throw error;
  });
  archive = { server: current.server, id, signal, epub };
  return epub;
}

export function isLegacyKavitaSeries(novel?: Novel) {
  return !!novel?.kavita && novel.kavita.bookId === undefined &&
    novel.chapters.some(({ kavitaFile }) => kavitaFile && kavitaFile.index === undefined);
}

export async function kavitaSeriesBooks(novel: Novel, saved?: Novel, downloaded?: Set<string>): Promise<Novel[]> {
  const series = novel.kavita;
  if (!series) return [];
  const legacy = isLegacyKavitaSeries(saved);
  const previousBookId = legacy ? undefined : saved?.kavita?.bookId ?? saved?.chapters[0]?.kavitaFile?.id;
  let entries: Entry[];
  try {
    const current = await requireConnection(series.server);
    const details = await request(current, `/api/Series/series-detail?seriesId=${series.seriesId}`, {}) as SeriesDetails;
    entries = [...(details.volumes ?? []).flatMap(({ chapters }) => chapters ?? []),
      ...(details.chapters ?? []), ...(details.specials ?? [])];
  } catch (cause) {
    if (!saved?.chapters.length) throw cause;
    entries = saved.chapters.flatMap(({ title, kavitaFile }) => kavitaFile
      ? [{ id: kavitaFile.id, title: legacy ? title : saved.title, format: epubFormat }] : []);
  }
  const books = new Map<number, Entry>();
  for (const entry of entries) {
    if (Number.isSafeInteger(entry.id) && (entry.format === undefined || entry.format === epubFormat)
      && !books.has(entry.id)) books.set(entry.id, entry);
  }
  if (legacy && saved && downloaded) {
    for (const { id, title, kavitaFile } of saved.chapters) {
      if (kavitaFile && downloaded.has(id) && !books.has(kavitaFile.id)) {
        books.set(kavitaFile.id, { id: kavitaFile.id, title });
      }
    }
  }
  if (!books.size) throw new Error('Kavita did not list any EPUBs for this title.');
  return Array.from(books.values(), ({ id, title, titleName }, index) => {
    const bookId = id === previousBookId ? novel.id : `${novel.id}:book:${id}`;
    return {
      id: bookId, source: novel.source,
      title: titleName?.trim() || title?.trim() || (books.size === 1 ? novel.title : `Book ${index + 1}`),
      kavita: { ...series, bookId: id }, chapters: [],
    };
  });
}

export async function resolveKavitaNovel(novel: Novel) {
  if (!novel.kavita) return novel;
  const current = await requireConnection(novel.kavita.server);
  const id = novel.kavita.bookId;
  if (id === undefined) throw new Error('Select a book in this Kavita series.');
  const epub = await openArchive(current, id);
  return { ...novel, author: epub.author, cover: epub.cover, summary: epub.summary,
    chapters: Array.from({ length: epub.count }, (_, index) => ({
      id: `${id}:${index}`, title: `Chapter ${index + 1}`, kavitaFile: { id, index },
    })) };
}

export async function readKavitaChapter(novel: Novel, chapter: Chapter, signal?: AbortSignal) {
  if (!novel.kavita || !chapter.kavitaFile) throw new Error('This chapter has no Kavita EPUB.');
  const current = await requireConnection(novel.kavita.server);
  const { id, index } = chapter.kavitaFile;
  const epub = await openArchive(current, id, signal);
  if (index !== undefined) return epub.chapterBody(index);
  return Array.from({ length: epub.count }, (_, page) => epub.chapterBody(page)).join('<hr />');
}
