import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

import { type Novel, type Repository } from './sources';

export type BookMetadata = { title?: string; author?: string; cover?: string; summary?: string };
export type Progress = { position: number; total: number; fraction: number };
export type LibraryGroup = { id: number; name: string };
export const allBooksLibraryId = 0;

let database: SQLiteDatabase | undefined;

function db() {
  if (database) return database;
  const connection = openDatabaseSync('library.db');
  connection.execSync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS metadata (
      id TEXT PRIMARY KEY, size INTEGER NOT NULL, modified INTEGER NOT NULL,
      title TEXT, author TEXT
    );
    CREATE TABLE IF NOT EXISTS progress (
      id TEXT PRIMARY KEY, position INTEGER NOT NULL,
      total INTEGER NOT NULL, fraction REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS extension_packages (
      id TEXT PRIMARY KEY, manifest TEXT NOT NULL, payload TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS extension_storage (
      id TEXT PRIMARY KEY REFERENCES extension_packages(id) ON DELETE CASCADE, value TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS clear_extension_storage AFTER UPDATE ON extension_packages
      BEGIN DELETE FROM extension_storage WHERE id = NEW.id; END;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS libraries (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE
    );
    CREATE TABLE IF NOT EXISTS library_books (
      library_id INTEGER NOT NULL, book_id TEXT NOT NULL,
      PRIMARY KEY (library_id, book_id),
      FOREIGN KEY (library_id) REFERENCES libraries(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS book_activity (id TEXT PRIMARY KEY, opened_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS online_books (
      id TEXT PRIMARY KEY, novel TEXT NOT NULL, added_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS extension_covers (
      book_id TEXT PRIMARY KEY REFERENCES online_books(id) ON DELETE CASCADE,
      source_id TEXT NOT NULL REFERENCES extension_packages(id) ON DELETE CASCADE,
      reference TEXT NOT NULL, uri TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS extension_cover_lookup ON extension_covers(reference);
    CREATE TRIGGER IF NOT EXISTS clear_replaced_covers AFTER UPDATE ON extension_packages
      BEGIN DELETE FROM extension_covers WHERE source_id = NEW.id; END;
    CREATE TRIGGER IF NOT EXISTS clear_changed_cover AFTER UPDATE OF novel ON online_books
      BEGIN DELETE FROM extension_covers WHERE book_id = NEW.id
        AND reference IS NOT json_extract(NEW.novel, '$.cover'); END;
    CREATE TABLE IF NOT EXISTS online_chapters (
      book_id TEXT NOT NULL REFERENCES online_books(id) ON DELETE CASCADE,
      chapter_id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (book_id, chapter_id)
    );
    CREATE TABLE IF NOT EXISTS chapter_read_states (
      book_id TEXT NOT NULL, chapter_id TEXT NOT NULL, is_read INTEGER NOT NULL,
      PRIMARY KEY (book_id, chapter_id)
    );
    CREATE TABLE IF NOT EXISTS source_repositories (url TEXT PRIMARY KEY, manifest TEXT NOT NULL);
  `);
  const version = connection.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  if (version < 1) {
    connection.execSync(`
      BEGIN;
      ALTER TABLE metadata ADD COLUMN cover TEXT;
      DELETE FROM metadata;
      PRAGMA user_version = 1;
      COMMIT;
    `);
  }
  if (version < 2) {
    connection.execSync(`
      BEGIN;
      ALTER TABLE libraries ADD COLUMN sort_position INTEGER NOT NULL DEFAULT 0;
      UPDATE libraries SET sort_position = id;
      PRAGMA user_version = 2;
      COMMIT;
    `);
  }
  if (version < 3) {
    connection.execSync(`
      BEGIN;
      ALTER TABLE metadata ADD COLUMN summary TEXT;
      DELETE FROM metadata;
      INSERT INTO libraries (id, name, sort_position) VALUES (0, '', 0);
      PRAGMA user_version = 3;
      COMMIT;
    `);
  }
  if (version < 4) {
    connection.execSync(`
      BEGIN;
      ALTER TABLE book_activity ADD COLUMN novel TEXT;
      PRAGMA user_version = 4;
      COMMIT;
    `);
  }
  if (version < 5) {
    // Retire only the bundled story. Imported copies have distinct file-based IDs.
    const id = 'online:lnreader-samples:lantern-at-low-tide';
    connection.withTransactionSync(() => {
      connection.execSync('DROP TABLE IF EXISTS hidden_samples');
      deleteBookRecords(connection, id);
      connection.runSync("DELETE FROM settings WHERE key = 'source:bundled-sample'");
      connection.execSync('PRAGMA user_version = 5');
    });
  }
  database = connection;
  return connection;
}

export function metadataFor(id: string, size: number, modified: number) {
  return db().getFirstSync<{ title: string | null; author: string | null; cover: string | null; summary: string | null }>(
    'SELECT title, author, cover, summary FROM metadata WHERE id = ? AND size = ? AND modified = ?',
    id, size, modified,
  );
}

export function saveMetadata(id: string, size: number, modified: number, metadata: BookMetadata) {
  db().runSync(
    `INSERT INTO metadata (id, size, modified, title, author, cover, summary) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET size = excluded.size, modified = excluded.modified,
       title = excluded.title, author = excluded.author, cover = excluded.cover, summary = excluded.summary`,
    id, size, modified, metadata.title ?? null, metadata.author ?? null, metadata.cover ?? null, metadata.summary ?? null,
  );
}

export function progressFor(id: string) {
  return db().getFirstSync<Progress>('SELECT position, total, fraction FROM progress WHERE id = ?', id) ?? undefined;
}

export function saveProgress(id: string, progress: Progress) {
  db().runSync(
    `INSERT INTO progress (id, position, total, fraction) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET position = excluded.position, total = excluded.total,
       fraction = excluded.fraction`,
    id, progress.position, progress.total, progress.fraction,
  );
}

export function chapterReadStates(bookId: string) {
  return new Map(db().getAllSync<{ chapter_id: string; is_read: number }>(
    'SELECT chapter_id, is_read FROM chapter_read_states WHERE book_id = ?', bookId,
  ).map(({ chapter_id, is_read }) => [chapter_id, is_read === 1]));
}

export function setChaptersRead(bookId: string, chapterIds: readonly string[], read: boolean, restartPosition?: number) {
  if (!chapterIds.length) return;
  const connection = db();
  connection.withTransactionSync(() => {
    for (const id of chapterIds) {
      connection.runSync(
        `INSERT INTO chapter_read_states (book_id, chapter_id, is_read) VALUES (?, ?, ?)
         ON CONFLICT(book_id, chapter_id) DO UPDATE SET is_read = excluded.is_read`,
        bookId, id, Number(read),
      );
    }
    if (!read && restartPosition !== undefined) {
      connection.runSync('UPDATE progress SET fraction = 0 WHERE id = ? AND position = ?', bookId, restartPosition);
    }
  });
}

export function setting(key: string) {
  return db().getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)?.value;
}

export function saveSetting(key: string, value: string) {
  db().runSync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key, value,
  );
}

export function libraryGroups() {
  return db().getAllSync<LibraryGroup>(
    "SELECT id, CASE WHEN id = 0 THEN 'All books' ELSE name END AS name FROM libraries ORDER BY sort_position, id",
  );
}

export function librarySortKey(id?: number) {
  return id === undefined ? 'library-sort' : `library-sort:${id}`;
}

export function createLibrary(name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Enter a library name.');
  const result = db().runSync(
    'INSERT INTO libraries (name, sort_position) VALUES (?, (SELECT COALESCE(MAX(sort_position), 0) + 1 FROM libraries)) ON CONFLICT(name) DO NOTHING',
    trimmed,
  );
  if (!result.changes) throw new Error('A library with that name already exists.');
  return { id: result.lastInsertRowId, name: trimmed };
}

export function renameLibrary(id: number, name: string) {
  if (id === allBooksLibraryId) return;
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Enter a library name.');
  const result = db().runSync('UPDATE OR IGNORE libraries SET name = ? WHERE id = ?', trimmed, id);
  if (!result.changes) throw new Error('A library with that name already exists.');
}

export function moveLibrary(id: number, direction: -1 | 1) {
  const connection = db();
  connection.withTransactionSync(() => {
    const groups = connection.getAllSync<{ id: number; sort_position: number }>(
      'SELECT id, sort_position FROM libraries ORDER BY sort_position, id',
    );
    const index = groups.findIndex((group) => group.id === id);
    const current = groups[index];
    const neighbor = groups[index + direction];
    if (!current || !neighbor) return;
    connection.runSync('UPDATE libraries SET sort_position = CASE id WHEN ? THEN ? ELSE ? END WHERE id IN (?, ?)',
      id, neighbor.sort_position, current.sort_position, id, neighbor.id);
  });
}

export function deleteLibrary(id: number) {
  if (id === allBooksLibraryId) return;
  const connection = db();
  connection.withTransactionSync(() => {
    connection.runSync('DELETE FROM libraries WHERE id = ?', id);
    connection.runSync("DELETE FROM settings WHERE key = ? OR (key = 'last-library' AND value = ?)",
      librarySortKey(id), String(id));
  });
}

export function libraryMemberships() {
  return db().getAllSync<{ libraryId: number; bookId: string }>(
    'SELECT library_id AS libraryId, book_id AS bookId FROM library_books',
  );
}

export function setBookLibrary(id: string, libraryId: number, included: boolean) {
  if (libraryId === allBooksLibraryId) return;
  if (included) {
    db().runSync('INSERT INTO library_books (library_id, book_id) VALUES (?, ?) ON CONFLICT DO NOTHING', libraryId, id);
  } else {
    db().runSync('DELETE FROM library_books WHERE library_id = ? AND book_id = ?', libraryId, id);
  }
}

function deleteBookRecords(connection: SQLiteDatabase, id: string) {
  connection.runSync('DELETE FROM online_books WHERE id = ?', id);
  connection.runSync('DELETE FROM library_books WHERE book_id = ?', id);
  connection.runSync('DELETE FROM metadata WHERE id = ?', id);
  connection.runSync('DELETE FROM progress WHERE id = ?', id);
  connection.runSync('DELETE FROM chapter_read_states WHERE book_id = ?', id);
  connection.runSync('DELETE FROM book_activity WHERE id = ?', id);
  connection.runSync("DELETE FROM settings WHERE key = ? OR (key = 'last-open-book' AND value = ?)",
    `book-settings:${id}`, id);
}

export function removeBookData(id: string, deleteFile?: () => void) {
  const connection = db();
  connection.withTransactionSync(() => {
    deleteBookRecords(connection, id);
    deleteFile?.();
  });
}

export function recordBookOpened(id: string, novel?: Novel) {
  db().runSync(
    `INSERT INTO book_activity (id, opened_at, novel) VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET opened_at = excluded.opened_at, novel = COALESCE(excluded.novel, book_activity.novel)`,
    id, Date.now(), novel ? JSON.stringify(novel) : null,
  );
}

export function readingHistory() {
  return db().getAllSync<{ id: string; opened_at: number; novel: string | null }>(
    'SELECT id, opened_at, novel FROM book_activity ORDER BY opened_at DESC, id',
  ).map(({ id, opened_at, novel }) => ({ id, openedAt: opened_at, novel: novel ? JSON.parse(novel) as Novel : undefined }));
}

export function clearReadingHistory(id?: string) {
  if (id === undefined) db().runSync('DELETE FROM book_activity');
  else db().runSync('DELETE FROM book_activity WHERE id = ?', id);
}

export function lastOpenedBooks() {
  const entries = db().getAllSync<{ id: string; openedAt: number }>(
    'SELECT id, opened_at AS openedAt FROM book_activity',
  );
  return new Map(entries.map(({ id, openedAt }) => [id, openedAt]));
}


export function savedNovels() {
  return db().getAllSync<{ novel: string; added_at: number }>('SELECT novel, added_at FROM online_books')
    .map(({ novel, added_at }) => ({ novel: JSON.parse(novel) as Novel, addedAt: added_at }));
}

export function savedNovel(id: string): Novel | undefined {
  const saved = db().getFirstSync<{ novel: string }>('SELECT novel FROM online_books WHERE id = ?', id);
  return saved ? JSON.parse(saved.novel) : undefined;
}

export function downloadedPluginBooks(query: string) {
  const term = query.trim().toLowerCase();
  const books = new Map<string, Novel[]>();
  const rows = db().getAllSync<{ novel: string }>(`
    SELECT novel FROM online_books b
    WHERE EXISTS (SELECT 1 FROM online_chapters c WHERE c.book_id = b.id)
    ORDER BY added_at DESC, id
  `);
  for (const row of rows) {
    const novel: Novel = JSON.parse(row.novel);
    if (!novel.plugin?.isolated || ![novel.title, novel.author].some(value => value?.toLowerCase().includes(term))) continue;
    const id = novel.plugin.id;
    const matches = books.get(id) ?? [];
    matches.push(novel);
    books.set(id, matches);
  }
  return books;
}

export function saveNovel(novel: Novel) {
  db().runSync('INSERT INTO online_books (id, novel, added_at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING',
    novel.id, JSON.stringify(novel), Date.now());
}

export function savedExtensionCover(reference: string) {
  return db().getFirstSync<{ bookId: string; uri: string }>(
    'SELECT book_id AS bookId, uri FROM extension_covers WHERE reference = ? LIMIT 1', reference,
  );
}

export function saveExtensionCover(bookId: string, sourceId: string, reference: string, uri: string) {
  // An image may finish decoding after the book was removed or its cover changed.
  db().runSync(`INSERT OR IGNORE INTO extension_covers (book_id, source_id, reference, uri)
    SELECT id, ?, ?, ? FROM online_books WHERE id = ?
      AND json_extract(novel, '$.plugin.id') = ? AND json_extract(novel, '$.cover') = ?
      AND EXISTS (SELECT 1 FROM extension_packages WHERE id = ?)`,
    sourceId, reference, uri, bookId, sourceId, reference, sourceId);
}

export function refreshScriptChapters(saved: Novel, latest: Novel) {
  if (!saved.plugin?.isolated || latest.id !== saved.id || latest.plugin?.id !== saved.plugin.id ||
      latest.plugin.path !== saved.plugin.path || !latest.chapters.length) return saved;
  const downloads = downloadedChapterIds(saved.id);
  const live = new Set(latest.chapters.map(chapter => chapter.id));
  // A source can hide chapters via preferences. Keep downloaded copies accessible offline.
  const retained = saved.chapters.filter(chapter => !live.has(chapter.id) && downloads.has(chapter.id));
  const novel = { ...latest, chapters: [...latest.chapters, ...retained] };
  const progress = progressFor(saved.id);
  const json = JSON.stringify(novel);
  db().withTransactionSync(() => {
    db().runSync('UPDATE online_books SET novel = ? WHERE id = ?', json, saved.id);
    db().runSync('UPDATE book_activity SET novel = ? WHERE id = ?', json, saved.id);
    if (!progress) return;
    const current = saved.chapters[progress.position - 1];
    const index = novel.chapters.findIndex(chapter => chapter.id === current?.id);
    saveProgress(saved.id, {
      position: index < 0 ? Math.min(progress.position, novel.chapters.length) : index + 1,
      fraction: index < 0 ? 0 : progress.fraction,
      total: novel.chapters.length,
    });
  });
  return novel;
}

export function refreshSavedNovel(saved: Novel, latest: Novel) {
  const incoming = new Map(latest.chapters.map((chapter) => [chapter.id, chapter]));
  const existing = new Set(saved.chapters.map(({ id }) => id));
  // Keep cached and bookmarked chapter positions stable even if a feed reorders or drops an entry.
  const novel = { ...latest, chapters: [
    ...saved.chapters.map((chapter) => incoming.get(chapter.id) ?? chapter),
    ...latest.chapters.filter(({ id }) => !existing.has(id)),
  ] };
  db().runSync('UPDATE online_books SET novel = ? WHERE id = ?', JSON.stringify(novel), saved.id);
  return novel;
}

export function downloadedChapterIds(id: string) {
  return new Set(db().getAllSync<{ chapter_id: string }>(
    'SELECT chapter_id FROM online_chapters WHERE book_id = ?', id,
  ).map(({ chapter_id }) => chapter_id));
}

export function downloadedChapter(bookId: string, chapterId: string) {
  return db().getFirstSync<{ body: string }>(
    'SELECT body FROM online_chapters WHERE book_id = ? AND chapter_id = ?', bookId, chapterId,
  )?.body;
}

export function downloadStorage(id: string) {
  return db().getFirstSync<{ count: number; bytes: number }>(
    'SELECT COUNT(*) AS count, COALESCE(SUM(length(CAST(body AS BLOB))), 0) AS bytes FROM online_chapters WHERE book_id = ?',
    id,
  ) ?? { count: 0, bytes: 0 };
}

export function removeDownloadedChapters(id: string, chapterId?: string) {
  if (chapterId === undefined) {
    db().runSync('DELETE FROM online_chapters WHERE book_id = ?', id);
  } else {
    db().runSync('DELETE FROM online_chapters WHERE book_id = ? AND chapter_id = ?', id, chapterId);
  }
}

export function downloadedEntries() {
  return db().getAllSync<{ bookId: string; chapterId: string; bytes: number }>(`
    SELECT book_id AS bookId, chapter_id AS chapterId, length(CAST(body AS BLOB)) AS bytes
    FROM online_chapters
  `);
}

export function removeDownloadSelection(entries: ReturnType<typeof downloadedEntries>) {
  db().withTransactionSync(() => {
    for (const { bookId, chapterId } of entries) removeDownloadedChapters(bookId, chapterId);
  });
}

export function saveDownloadedChapter(id: string, chapter: string, body: string) {
  db().runSync(`INSERT INTO online_chapters (book_id, chapter_id, body) VALUES (?, ?, ?)
    ON CONFLICT(book_id, chapter_id) DO UPDATE SET body = excluded.body`, id, chapter, body);
}

export function sourceRepositories() {
  return db().getAllSync<{ manifest: string }>('SELECT manifest FROM source_repositories ORDER BY url')
    .map(({ manifest }) => JSON.parse(manifest) as Repository);
}

export function saveSourceRepository(repository: Repository) {
  db().runSync(`INSERT INTO source_repositories (url, manifest) VALUES (?, ?)
    ON CONFLICT(url) DO UPDATE SET manifest = excluded.manifest`, repository.url, JSON.stringify(repository));
}

export function removeSourceRepository(url: string) {
  db().runSync('DELETE FROM source_repositories WHERE url = ?', url);
}

export function sourceOrder(): string[] {
  const raw = setting('source:order');
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function saveSourceOrder(order: string[]) {
  saveSetting('source:order', JSON.stringify(order));
}

export function kavitaInstalled(): boolean {
  return setting('extension:kavita:installed') === 'true';
}

export function setKavitaInstalled(installed: boolean) {
  saveSetting('extension:kavita:installed', installed ? 'true' : 'false');
}

export function planMigration(fromId: string, target: Novel) {
  const source = savedNovel(fromId);
  if (!source) throw new Error('This book is no longer in your library.');
  if (fromId === target.id || savedNovel(target.id)) throw new Error('This edition is already in your library.');
  if (!target.chapters.length || target.royalRoad) throw new Error('Choose an edition with readable chapters.');
  if (new Set(target.chapters.map(chapter => chapter.id)).size !== target.chapters.length) {
    throw new Error('The new source returned duplicate chapter IDs.');
  }

  // IDs are scoped to each provider. Match unique titles before considering positions.
  const compareVolumes = source.chapters.some(c => c.volume) && target.chapters.some(c => c.volume);
  const normalize = (value = '') => value.trim().replace(/\s+/g, ' ').toLowerCase();
  function titles(book: Novel) {
    const map = new Map<string, number>();
    book.chapters.forEach(({ title, volume }, index) => {
      if (!title.trim()) return;
      const key = JSON.stringify([compareVolumes ? normalize(volume) : '', normalize(title)]);
      map.set(key, map.has(key) ? -1 : index);
    });
    return map;
  }
  const oldTitles = titles(source);
  const newTitles = titles(target);
  const matches = new Map<number, number>();
  for (const [title, index] of oldTitles) {
    const next = newTitles.get(title);
    if (index >= 0 && next !== undefined && next >= 0) matches.set(index, next);
  }
  const used = new Set(matches.values());
  // A legacy RSS listing only contains recent releases. Its first item may be chapter 200.
  let positional = false;
  if (!source.royalRoad && source.chapters.length === target.chapters.length) {
    source.chapters.forEach(({ volume }, index) => {
      if (compareVolumes && normalize(volume) !== normalize(target.chapters[index].volume)) return;
      if (!matches.has(index) && !used.has(index)) {
        matches.set(index, index);
        positional = true;
      }
    });
  }

  const oldStates = chapterReadStates(fromId);
  const states = new Map<string, boolean>();
  for (const [index, next] of matches) {
    const read = oldStates.get(source.chapters[index].id);
    if (read !== undefined) states.set(target.chapters[next].id, read);
  }
  const old = progressFor(fromId);
  const current = old && matches.get(old.position - 1);
  const progress = old && current !== undefined
    ? { ...old, position: current + 1, total: target.chapters.length } : undefined;
  return {
    progress, states, positional, unmatched: oldStates.size - states.size,
    missingPosition: !!old && !progress, downloads: downloadStorage(fromId).count,
  };
}

export function migrateNovel(fromId: string, toNovel: Novel) {
  const connection = db();
  connection.withTransactionSync(() => {
    const { states, progress } = planMigration(fromId, toNovel);
    const json = JSON.stringify(toNovel);
    connection.runSync(`INSERT INTO online_books (id, novel, added_at)
      SELECT ?, ?, added_at FROM online_books WHERE id = ?`, toNovel.id, json, fromId);
    connection.runSync(`INSERT OR IGNORE INTO library_books (library_id, book_id)
      SELECT library_id, ? FROM library_books WHERE book_id = ?`, toNovel.id, fromId);
    for (const [id, read] of states) {
      connection.runSync('INSERT OR REPLACE INTO chapter_read_states (book_id, chapter_id, is_read) VALUES (?, ?, ?)',
        toNovel.id, id, Number(read));
    }
    if (progress) saveProgress(toNovel.id, progress);
    const settings = setting(`book-settings:${fromId}`);
    if (settings !== undefined) saveSetting(`book-settings:${toNovel.id}`, settings);
    if (setting('last-open-book') === fromId) saveSetting('last-open-book', toNovel.id);
    connection.runSync(`INSERT INTO book_activity (id, opened_at, novel)
      SELECT ?, opened_at, ? FROM book_activity WHERE id = ?
      ON CONFLICT(id) DO UPDATE SET opened_at = MAX(opened_at, excluded.opened_at), novel = excluded.novel`,
      toNovel.id, json, fromId);
    // Delete old downloads only after every write succeeds, in this same transaction.
    deleteBookRecords(connection, fromId);
  });
}

export function extensionManifests() {
  return db().getAllSync<{ manifest: string }>('SELECT manifest FROM extension_packages ORDER BY rowid');
}

export function extensionPackage(id: string) {
  return db().getFirstSync<{ manifest: string; payload: string }>(
    'SELECT manifest, payload FROM extension_packages WHERE id = ?', id);
}

export function replaceExtension(id: string, manifest: string, payload: string) {
  db().runSync(
    `INSERT INTO extension_packages (id, manifest, payload) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET manifest = excluded.manifest, payload = excluded.payload`,
    id, manifest, payload,
  );
}

export function readExtensionStorage(id: string) {
  return db().getFirstSync<{ value: string }>('SELECT value FROM extension_storage WHERE id = ?', id)?.value;
}

export function writeExtensionStorage(id: string, value: string) {
  if (value.length > 32768) throw new Error('Extension storage limit reached.');
  const parsed = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid extension storage.');
  db().runSync('INSERT OR REPLACE INTO extension_storage (id, value) VALUES (?, ?)', id, value);
}

export function forgetExtension(id: string) {
  db().runSync('DELETE FROM extension_packages WHERE id = ?', id);
}
