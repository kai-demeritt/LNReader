import { URL } from 'react-native-url-polyfill';
import { safeChapter } from './chapter-markup';
import { fromByteArray } from 'base64-js';
import { runExtension } from './extension-executor';
import { extensionRequest, sourceText } from './extension-http';
import { plainChapter, approvedUrl, type Catalog } from './extension-policy';
import { allowedContent, permitted, type Installed } from './plugin-repositories';
import { extensionPackage, savedExtensionCover } from './reader-state';
import type { Novel, Source } from './sources';

// Keep the entire worker and all JavaScript adapters out of store bundles.
const development: typeof import('./development-plugins') | undefined =
  process.env.EXPO_PUBLIC_LNREADER_EDITION === 'community' ||
  (__DEV__ && process.env.EXPO_PUBLIC_DEV_PLUGINS === '1') ? require('./development-plugins') : undefined;
export const ExtensionHost = development?.ExtensionExecutor;

function installed(id: string) {
  const row = extensionPackage(id);
  if (!row) throw new Error('Install this source again to read online chapters.');
  const entry: Installed = JSON.parse(row.manifest);
  if (!permitted(entry)) throw new Error('Access to this source is restricted.');
  return { entry, payload: row.payload };
}

export function checkReadingAccess(plugin: Novel['plugin']) {
  if (!plugin) return;
  if (!plugin.isolated) throw new Error('Reinstall this older source and use Browse → Migrate to reconnect the book.');
  if (!allowedContent(plugin.id, plugin.rating)) throw new Error('Access to this source is restricted in Extensions.');
}

function coverReference(id: string, url?: string) {
  return url ? 'extension-cover:' + JSON.stringify([id, url]) : undefined;
}

export async function loadCover(reference: string, signal: AbortSignal) {
  const [id, url] = JSON.parse(reference.slice('extension-cover:'.length));
  if (typeof id !== 'string' || typeof url !== 'string') return undefined;
  const { entry } = installed(id);
  approvedUrl(url, entry.site, entry.origins);
  const cached = savedExtensionCover(reference);
  if (cached) return { reference, sourceId: id, uri: cached.uri, cachedFor: cached.bookId };
  const { status, type, bytes } = await extensionRequest(url, entry.site, signal, undefined, { origins: entry.origins });
  if (status !== 200 || !type || !/^image\/(jpeg|png|webp|gif)$/.test(type)) return undefined;
  return { reference, sourceId: id, uri: 'data:' + type + ';base64,' + fromByteArray(bytes) };
}

export function pluginSource(id: string, signal?: AbortSignal): Source {
  function source(): Source {
    const { entry, payload } = installed(id);
    function book(path: string, title: string, cover?: string): Novel {
      let image: string | undefined;
      if (cover) {
        try { image = coverReference(id, approvedUrl(cover, entry.site, entry.origins)); } catch { /* Use the placeholder. */ }
      }
      return {
        id: 'online:extension:' + id + ':' + encodeURIComponent(path), title, cover: image,
        source: entry.name, chapters: [], plugin: { id, path, isolated: true, rating: entry.rating },
      };
    }
    if (entry.kind === 'script') {
      if (!development) throw new Error('JavaScript sources require LNReader Community.');
      return development.scriptSource(book, (method, args) =>
        runExtension({
          id, method, args, code: payload, site: entry.site, origins: entry.origins, allowPost: entry.allowPost,
          browserAccess() {
            const current = installed(id);
            if (current.payload !== payload || JSON.stringify(current.entry) !== JSON.stringify(entry)) {
              throw new Error('Extension changed. Open the source again.');
            }
            return { name: entry.name, publisher: new URL(entry.url).origin };
          },
        }, signal));
    }
    const { books }: Catalog = JSON.parse(payload);
    return {
      async search(query) {
        const term = query.trim().toLowerCase();
        return books.filter(item => (item.title + ' ' + (item.author ?? '')).toLowerCase().includes(term))
          .map(item => ({
            ...book(item.id, item.title, item.cover), author: item.author, summary: item.summary,
            chapters: item.chapters.map(({ id, title, volume }) => ({ id, title, volume })),
          }));
      },
      async details(novel) { return novel; },
      async chapter(novel, chapter) {
        const item = books.find(b => b.id === novel.plugin?.path)?.chapters.find(c => c.id === chapter.id);
        if (!item) throw new Error('Chapter unavailable in the installed catalog.');
        const content = item.text ?? await sourceText(item.url!, entry.url, signal);
        return item.format === 'xhtml' ? safeChapter(content) : plainChapter(content);
      },
    };
  }
  return {
    async search(query, page, filters) { return source().search(query, page, filters); },
    async details(novel) { return source().details(novel); },
    async chapter(novel, chapter) { return source().chapter(novel, chapter); },
  };
}
