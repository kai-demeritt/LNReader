import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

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
    CREATE TABLE IF NOT EXISTS hidden_samples (id TEXT PRIMARY KEY);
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

export function hiddenSampleIds() {
  return new Set(db().getAllSync<{ id: string }>('SELECT id FROM hidden_samples').map(({ id }) => id));
}

export function removeBookData(id: string, deleteFile?: () => void) {
  const connection = db();
  connection.withTransactionSync(() => {
    if (!deleteFile) connection.runSync('INSERT OR IGNORE INTO hidden_samples (id) VALUES (?)', id);
    connection.runSync('DELETE FROM library_books WHERE book_id = ?', id);
    connection.runSync('DELETE FROM metadata WHERE id = ?', id);
    connection.runSync('DELETE FROM progress WHERE id = ?', id);
    connection.runSync('DELETE FROM book_activity WHERE id = ?', id);
    connection.runSync("DELETE FROM settings WHERE key = ? OR (key = 'last-open-book' AND value = ?)",
      `book-settings:${id}`, id);
    deleteFile?.();
  });
}

export function recordBookOpened(id: string) {
  db().runSync(
    'INSERT INTO book_activity (id, opened_at) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET opened_at = excluded.opened_at',
    id, Date.now(),
  );
}

export function lastOpenedBooks() {
  const entries = db().getAllSync<{ id: string; openedAt: number }>(
    'SELECT id, opened_at AS openedAt FROM book_activity',
  );
  return new Map(entries.map(({ id, openedAt }) => [id, openedAt]));
}
