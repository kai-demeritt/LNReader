import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

export type BookMetadata = { title?: string; author?: string };
export type Progress = { position: number; total: number; fraction: number };

let database: SQLiteDatabase | undefined;

function db() {
  if (database) return database;
  const connection = openDatabaseSync('library.db');
  connection.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS metadata (
      id TEXT PRIMARY KEY, size INTEGER NOT NULL, modified INTEGER NOT NULL,
      title TEXT, author TEXT
    );
    CREATE TABLE IF NOT EXISTS progress (
      id TEXT PRIMARY KEY, position INTEGER NOT NULL,
      total INTEGER NOT NULL, fraction REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  database = connection;
  return connection;
}

export function metadataFor(id: string, size: number, modified: number) {
  return db().getFirstSync<{ title: string | null; author: string | null }>(
    'SELECT title, author FROM metadata WHERE id = ? AND size = ? AND modified = ?',
    id, size, modified,
  );
}

export function saveMetadata(id: string, size: number, modified: number, metadata: BookMetadata) {
  db().runSync(
    `INSERT INTO metadata (id, size, modified, title, author) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET size = excluded.size, modified = excluded.modified,
       title = excluded.title, author = excluded.author`,
    id, size, modified, metadata.title ?? null, metadata.author ?? null,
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
