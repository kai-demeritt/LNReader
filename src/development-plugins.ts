import { safeChapter } from './chapter-markup';
import type { ExtensionCall } from './extension-executor';
import type { Novel, Source } from './sources';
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
    async search(query) {
      const search = query.trim();
      const items = await call(search ? 'searchNovels' : 'popularNovels', search ? [search, 1] : [1, {}]);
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
      const chapters = new Map<string, string>();
      if (Array.isArray(details.chapters)) {
        for (const chapter of details.chapters.slice(0, 5000)) {
          const item = entryObject(chapter);
          const path = entryText(item.path);
          const title = entryText(item.name, 350);
          if (path && title) chapters.set(path, title);
        }
      }
      return { ...novel, cover: book(novel.plugin.path, novel.title, entryText(details.cover)).cover ?? novel.cover, title: entryText(details.name, 350) ?? novel.title,
        author: entryText(details.author, 350), summary: entryText(details.summary, 10000),
        chapters: Array.from(chapters, ([id, title]) => ({ id, title })) };
    },
    async chapter(_, chapter) {
      return safeChapter(await call('parseChapter', [chapter.id]));
    },
  };
}
