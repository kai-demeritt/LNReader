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
  origins?: string[];
  allowPost?: boolean;
};
export type Repository = { url: string; name: string; plugins: Entry[]; skipped: number };
export type Catalog = { books: CatalogBook[] };
type CatalogBook = {
  id: string; title: string; author?: string; summary?: string; cover?: string;
  chapters: { id: string; title: string; volume?: string; text?: string; url?: string; format?: 'xhtml' }[];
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
      const item = {
        id: field(chapter.id, 'chapter ID'), title: field(chapter.title, 'chapter title'),
        ...(chapter.volume == null ? {} : { volume: field(chapter.volume, 'volume name', 160) }),
      };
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
    const permissions = kind === 'script' && entry.permissions != null ? record(entry.permissions) : {};
    const requested = permissions.origins ?? [];
    if (!Array.isArray(requested) || requested.length > 3) throw new Error('Choose up to three extra origins.');
    const origins = [...new Set(requested.map(value => {
      const url = new URL(https(value));
      if (url.href !== url.origin + '/' || url.hostname.includes('*')) throw new Error('Expected an exact HTTPS origin.');
      return url.origin;
    }))];
    const rating = entry.rating === 'general' && entry.isNSFW !== true ? 'general' :
      entry.rating === 'mature' || entry.isNSFW === true ? 'mature' : 'unrated';
    plugins.push({
      id: encodeURIComponent(url) + ':' + encodeURIComponent(sourceId), sourceId, site, kind,
      ...(origins.length ? { origins } : {}),
      ...(permissions.post === true ? { allowPost: true } : {}),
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

// Resolve a worker-supplied path against grants read from the installed manifest.
// Never accept grants from a worker message.
export function approvedUrl(input: string, site: string, origins: readonly string[] = []) {
  const url = new URL(https(input, site));
  if (url.origin !== new URL(site).origin && !origins.includes(url.origin)) {
    throw new Error('This source cannot contact another host. Blocked ' + url.origin);
  }
  return url.href;
}

// A reader can supplement a legacy index with independently verified HTTPS sites.
// Require canonical spelling so the grant is exactly what was shown on screen.
export function installationOrigins(entry: Entry, additional: readonly string[]) {
  const origins = new Set(entry.origins);
  if (entry.kind !== 'script' && additional.length) throw new Error('Catalog permissions cannot be changed.');
  for (const input of additional) {
    const value = field(input, 'site', 300);
    const url = new URL(https(value));
    if (url.hostname.includes('*') || (value !== url.origin && value !== url.origin + '/')) {
      throw new Error('Enter an exact HTTPS site without a path.');
    }
    if (url.origin === new URL(entry.site).origin || origins.has(url.origin)) {
      throw new Error('That site is already listed.');
    }
    origins.add(url.origin);
    if (origins.size > 3) throw new Error('Choose up to three extra sites.');
  }
  return [...origins];
}

export function requestOptions(input: unknown, allowPost = false) {
  const data = record(input ?? {});
  const method = data.method ?? 'GET';
  if (method !== 'GET' && !(method === 'POST' && allowPost)) throw new Error('Request method not approved.');
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(record(data.headers ?? {}))) {
    const name = key.toLowerCase();
    if (!['accept', 'accept-language', 'content-type', 'x-requested-with'].includes(name)) {
      throw new Error('Unsupported extension request header.');
    }
    const text = field(value, 'header', 512);
    if (name === 'content-type' && text.toLowerCase() === 'application/grpc-web+proto') {
      headers[name] = text.toLowerCase();
      continue;
    }
    if (name === 'content-type' && !/^(application\/(json|x-www-form-urlencoded)|text\/plain)(;\s*charset=utf-8)?$/i.test(text)) {
      throw new Error('Unsupported request content type.');
    }
    headers[name] = text;
  }
  const body = data.body;
  const grpc = headers['content-type'] === 'application/grpc-web+proto';
  if (grpc || data.frame !== undefined) {
    const frame = data.frame;
    if (!grpc || method !== 'POST' || body !== undefined || data.form !== undefined ||
        !Array.isArray(frame) || frame.length < 5 || frame.length > 32768 ||
        frame.some(byte => !Number.isInteger(byte) || byte < 0 || byte > 255) ||
        frame[0] !== 0 || frame[1] !== 0 || frame[2] !== 0 || frame[3] * 256 + frame[4] !== frame.length - 5) {
      throw new Error('Expected one uncompressed gRPC-Web message.');
    }
    return { method, headers, body: Uint8Array.from(frame) };
  }
  if (body !== undefined && (method !== 'POST' || typeof body !== 'string' || body.length > 32768)) {
    throw new Error('Invalid or oversized extension request body.');
  }
  if (data.form === undefined) return { method, headers, body };
  if (method !== 'POST' || body !== undefined || headers['content-type'] ||
      !Array.isArray(data.form) || data.form.length > 64) throw new Error('Invalid extension form.');
  const form = new FormData();
  let size = 0;
  for (const pair of data.form) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' ||
        !/^[a-zA-Z0-9_.[\]-]{1,100}$/.test(pair[0]) || typeof pair[1] !== 'string') {
      throw new Error('Expected a text-only form.');
    }
    size += pair[0].length + pair[1].length;
    if (size > 32768) throw new Error('Extension form too large.');
    form.append(pair[0], pair[1]);
  }
  return { method, headers, body: form };
}
