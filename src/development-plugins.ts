import { safeChapter } from './chapter-markup';
import type { ExtensionCall } from './extension-executor';
import type { Chapter, Novel, Source } from './sources';
export { ExtensionExecutor } from './ExtensionExecutor';

function entryObject(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid extension response.');
  return value as Record<string, unknown>;
}

function entryText(value: unknown, max = 2048) {
  if (typeof value !== 'string') return undefined;
  return value.trim().slice(0, max) || undefined;
}

export function scriptSource(
  book: (path: string, name: string, cover?: string) => Novel,
  call: (method: ExtensionCall['method'], args: ExtensionCall['args']) => Promise<unknown>,
): Source {
  return {
    async search(query, page = 1, filters) {
      const search = query.trim();
      const items = await call(search ? 'searchNovels' : 'popularNovels', search ? [search, page] : [page, filters ? { filters } : {}]);
      if (!Array.isArray(items)) throw new Error('The extension did not return a book list.');
      return items.slice(0, 200).flatMap((item): Novel[] => {
        const entry = entryObject(item);
        const path = entryText(entry.path);
        const title = entryText(entry.name, 350);
        if (!path || !title) return [];
        return [book(path, title, entryText(entry.cover))];
      });
    },
    async details(novel) {
      if (!novel.plugin) throw new Error('Missing extension book path.');
      const details = entryObject(await call('parseNovel', [novel.plugin.path]));
      const chapters = new Map<string, Chapter>();
      const pages = details.totalPages ?? 1;
      if (typeof pages !== 'number' || !Number.isInteger(pages) || pages < 1 || pages > 50) {
        throw new Error('Expected between 1 and 50 chapter pages.');
      }
      const firstPage = Array.isArray(details.chapters) && details.chapters.length > 0;
      for (let page = 1; page <= pages; page++) {
        const data = page === 1 && (firstPage || details.totalPages == null)
          ? details : entryObject(await call('parsePage', [novel.plugin.path, String(page)]));
        if (!Array.isArray(data.chapters)) throw new Error('Missing chapter list for page ' + page);
        for (const chapter of data.chapters) {
          const item = entryObject(chapter);
          const path = entryText(item.path);
          const title = entryText(item.name, 350);
          // Some plugins use page for a named volume. Numeric pages are transport details.
          const volume = entryText(item.page, 160);
          if (path && title) {
            const chapter: Chapter = { id: path, title };
            if (volume && !/^\d+$/.test(volume) && !/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(volume)) {
              chapter.volume = volume;
            }
            chapters.set(path, chapter);
          }
          if (chapters.size > 5000) throw new Error('This source exceeds the 5,000 chapter limit.');
        }
      }
      return { ...novel, cover: book(novel.plugin.path, novel.title, entryText(details.cover)).cover ?? novel.cover, title: entryText(details.name, 350) ?? novel.title,
        author: entryText(details.author, 350), summary: entryText(details.summary, 10000),
        chapters: Array.from(chapters.values()) };
    },
    async chapter(_, chapter) {
      return safeChapter(await call('parseChapter', [chapter.id]));
    },
  };
}
