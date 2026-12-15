import { URL } from 'react-native-url-polyfill';

export type Entry = {
  id: string;
  sourceId: string;
  name: string;
  version: string;
  lang: string;
  kind: 'catalog' | 'script';
  rating: 'general' | 'mature' | 'unrated';
  site: string;
  url: string;
  inline?: string;
};
export type Repository = { url: string; name: string; plugins: Entry[]; skipped: number };
export type Catalog = { books: CatalogBook[] };
type CatalogBook = {
  id: string; title: string; author?: string; summary?: string; cover?: string;
  chapters: { id: string; title: string; text?: string; url?: string; format?: 'xhtml' }[];
};

export function record(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected a JSON object.');
  return input as Record<string, unknown>;
}

export function field(input: unknown, name: string, max = 300) {
  if (typeof input !== 'string' || !input.trim() || input.length > max || /[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(input)) {
    throw new Error(`Invalid ${name}.`);
  }
  return input.trim();
}

export function https(input: unknown, base?: string) {
  const url = new URL(field(input, 'HTTPS address', 2048), base);
  if (url.protocol !== 'https:' || url.username || url.password || url.href.length > 2048) {
    throw new Error('Use an HTTPS address without credentials.');
  }
  url.hash = '';
  return url.href;
}

export function sameOrigin(input: unknown, base: string) {
  const url = https(input, base);
  if (new URL(url).origin !== new URL(base).origin) throw new Error('This source cannot contact another host.');
  return url;
}

function unique<T extends { id: string }>(items: T[]) {
  if (new Set(items.map(item => item.id)).size !== items.length) throw new Error('Duplicate ID in source.');
  return items;
}

export function parseCatalog(data: unknown, base?: string): Catalog {
  const catalog = record(data);
  if (catalog.version !== 1 || !Array.isArray(catalog.books) || catalog.books.length > 500) {
    throw new Error('Expected a version 1 catalog with up to 500 books.');
  }
  function resource(value: unknown) {
    if (!base) throw new Error('Local catalogs can only contain embedded text.');
    return sameOrigin(value, base);
  }
  let total = 0;
  const books = catalog.books.map(raw => {
    const book = record(raw);
    if (!Array.isArray(book.chapters) || !book.chapters.length || book.chapters.length > 2000 ||
        (total += book.chapters.length) > 10000) throw new Error('Invalid catalog chapter count.');
    const chapters = book.chapters.map(rawChapter => {
      const chapter = record(rawChapter);
      const item = { id: field(chapter.id, 'chapter ID'), title: field(chapter.title, 'chapter title') };
      if (chapter.format != null && chapter.format !== 'xhtml') throw new Error('Unknown chapter format.');
      if (chapter.format === 'xhtml') {
        if (chapter.text != null) throw new Error('Use a URL for XHTML chapters.');
        return { ...item, url: resource(chapter.url), format: 'xhtml' as const };
      }
      if (typeof chapter.text === 'string' && chapter.text.trim() && chapter.url == null) {
        return { ...item, text: chapter.text };
      }
      if (chapter.text != null) throw new Error('Each chapter needs text or a URL.');
      return { ...item, url: resource(chapter.url) };
    });
    return {
      id: field(book.id, 'book ID'), title: field(book.title, 'book title'),
      author: book.author == null ? undefined : field(book.author, 'author'),
      summary: book.summary == null ? undefined : field(book.summary, 'summary', 10000),
      cover: book.cover == null ? undefined : resource(book.cover),
      chapters: unique(chapters),
    };
  });
  return { books: unique(books) };
}

// A repository never supplies the storage key. Identical IDs on different hosts stay separate.
export function parseIndex(input: unknown, address?: string): Repository {
  const envelope = Array.isArray(input) ? undefined : record(input);
  const direct = Array.isArray(envelope?.books);
  const entries = direct ? [envelope] : envelope ? envelope.sources : input;
  if (!Array.isArray(entries) || !entries.length || entries.length > 1500) {
    throw new Error('Expected an extension repository or a version 1 book catalog.');
  }
  const url = address ? https(address) : 'file:' + encodeURIComponent(field(envelope?.id, 'local repository ID'));
  const name = envelope?.name ? field(envelope.name, 'repository name') : new URL(url).hostname;
  const plugins: Entry[] = [];
  for (const raw of entries) {
    const entry = record(raw);
    const sourceId = field(direct ? (entry.id ?? 'catalog') : entry.id, 'source ID');
    const inline = direct ? input : entry.catalog;
    const kind = inline != null || entry.lnreaderCatalog != null ? 'catalog' : 'script';
    if (!address && inline == null) throw new Error('File imports only support embedded catalogs.');
    const target = inline != null ? url : kind === 'catalog'
      ? sameOrigin(entry.lnreaderCatalog, url) : https(entry.url, url);
    let site = target;
    if (kind === 'script') {
      // Some LNReader entries expect a user-configured server or only support HTTP.
      try {
        site = https(entry.site);
      } catch {
        if (Array.isArray(input)) continue;
        throw new Error('The script needs a fixed HTTPS site.');
      }
    }
    const rating = entry.rating === 'general' && entry.isNSFW !== true ? 'general' :
      entry.rating === 'mature' || entry.isNSFW === true ? 'mature' : 'unrated';
    plugins.push({
      id: encodeURIComponent(url) + ':' + encodeURIComponent(sourceId), sourceId, site, kind,
      rating, name: field(entry.name, 'source name'), lang: field(entry.lang ?? 'All languages', 'language'),
      version: field(direct ? String(entry.revision ?? 1) : entry.version, 'source version', 64),
      url: target, inline: inline == null ? undefined : JSON.stringify(parseCatalog(inline, address)),
    });
  }
  if (!plugins.length) throw new Error('No sources with a usable HTTPS address.');
  return { url, name, plugins: unique(plugins), skipped: entries.length - plugins.length };
}

export function plainChapter(text: string) {
  if (!text.trim()) throw new Error('The chapter is empty.');
  return text.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .split(/\n\s*\n/).map(p => '<p>' + p.replace(/\r?\n/g, '<br>') + '</p>').join('');
}
