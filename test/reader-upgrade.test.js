const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const ts = require('typescript');

// Run the actual migrations against SQLite without starting React Native.
function openReader(db) {
  const connection = {
    execSync: sql => db.exec(sql),
    runSync(sql, ...values) {
      const { changes, lastInsertRowid } = db.prepare(sql).run(...values);
      return { changes, lastInsertRowId: lastInsertRowid };
    },
    getFirstSync: (sql, ...values) => db.prepare(sql).get(...values),
    getAllSync: (sql, ...values) => db.prepare(sql).all(...values),
    withTransactionSync(fn) {
      db.exec('BEGIN');
      try {
        fn();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const source = readFileSync('src/reader-state.ts', 'utf8');
  const api = {};
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, {
    exports: api,
    require(name) {
      assert.equal(name, 'expo-sqlite');
      return { openDatabaseSync: () => connection };
    },
  });
  return api;
}

test('upgrading removes only the retired story and preserves imported books and other downloads', () => {
  const db = new DatabaseSync(':memory:');
  const old = openReader(db);
  const story = 'online:lnreader-samples:lantern-at-low-tide';
  const other = 'online:kavita:example:42';
  const local = 'import:Alice.epub';
  old.saveSetting('last-open-book', story);
  for (const id of [story, other]) {
    old.saveNovel({ id });
    db.prepare('INSERT INTO online_chapters VALUES (?, ?, ?)').run(id, '1', 'chapter');
  }
  for (const id of [story, other, local]) {
    old.saveProgress(id, { position: 2, total: 3, fraction: 0.5 });
  }
  db.exec('CREATE TABLE hidden_samples(id TEXT PRIMARY KEY); PRAGMA user_version = 4');
  const reader = openReader(db);
  assert.equal(reader.setting('last-open-book'), undefined);
  assert.equal(reader.progressFor(story), undefined);
  assert.equal(reader.downloadedChapter(story, '1'), undefined);
  assert.equal(reader.downloadedChapter(other, '1'), 'chapter');
  assert.equal(reader.progressFor(local).position, 2);
  assert.equal(reader.progressFor(other).fraction, 0.5);
  db.close();
});

test('refreshing a saved plugin list follows chapter IDs and preserves downloads and history', () => {
  const db = new DatabaseSync(':memory:');
  const reader = openReader(db);
  const id = 'online:extension:test';
  const book = (...ids) => ({
    id, plugin: { id: 'source', path: 'test', isolated: true },
    chapters: ids.map(id => ({ id, title: id })),
  });
  const saved = book('intro', 'one', 'two', 'notes');
  reader.saveNovel(saved);
  reader.recordBookOpened(id, saved);
  reader.saveDownloadedChapter(id, 'intro', 'offline');
  reader.saveProgress(id, { position: 3, total: 4, fraction: 0.35 });
  reader.setChaptersRead(id, ['one'], true);
  const latest = reader.refreshScriptChapters(saved, book('two', 'one', 'three'));
  assert.deepEqual(Array.from(latest.chapters, c => c.id), ['two', 'one', 'three', 'intro']);
  assert.deepEqual({ ...reader.progressFor(id) }, { position: 1, total: 4, fraction: 0.35 });
  assert.equal(reader.chapterReadStates(id).get('one'), true);
  assert.equal(reader.downloadedChapter(id, 'intro'), 'offline');
  assert.equal(JSON.stringify(reader.readingHistory()[0].novel), JSON.stringify(latest));
  assert.equal(JSON.stringify(reader.savedNovel(id)), JSON.stringify(latest));
  reader.refreshScriptChapters(latest, book('one'));
  assert.deepEqual({ ...reader.progressFor(id) }, { position: 1, total: 2, fraction: 0 });
  const before = JSON.stringify(reader.savedNovel(id));
  reader.refreshScriptChapters(latest, book());
  reader.refreshScriptChapters(latest, { ...book('other'), id: 'other' });
  assert.equal(JSON.stringify(reader.savedNovel(id)), before);
  db.close();
});

test('offline browse only returns downloaded, isolated books grouped by source and filtered by title or author', () => {
  const db = new DatabaseSync(':memory:');
  const reader = openReader(db);
  for (const [id, source, title, author] of [
    ['a', 'one', 'The Time Machine', 'H. G. Wells'],
    ['b', 'two', 'Time', 'Another author'],
    ['legacy', 'one', 'Time'],
    ['empty', 'one', 'Time'],
    ['server', undefined, 'Time'],
  ]) {
    reader.saveNovel({ id, title, author, plugin: source && { id: source, isolated: id !== 'legacy' } });
    if (id !== 'empty') reader.saveDownloadedChapter(id, '1', 'downloaded');
  }
  reader.saveDownloadedChapter('a', '2', 'another');
  const books = reader.downloadedPluginBooks(' TiME ');
  assert.deepEqual(Array.from(books.get('one'), book => book.id), ['a']);
  assert.deepEqual(Array.from(books.get('two'), book => book.id), ['b']);
  assert.equal(books.size, 2);
  assert.equal(reader.downloadedPluginBooks('wells').size, 1);
  reader.removeDownloadedChapters('a');
  assert.equal(reader.downloadedPluginBooks('wells').size, 0);
  db.close();
});

test('source migration transfers noncontiguous read and unread marks, settings, history and library membership', () => {
  const db = new DatabaseSync(':memory:');
  const reader = openReader(db);
  const saved = { id: 'old', chapters: ['A', 'B', 'C'].map(title => ({ id: title, title })) };
  const target = { id: 'new', chapters: ['Intro', 'b', 'C', 'A'].map(title => ({ id: 'new-' + title, title })) };
  reader.saveNovel(saved);
  const library = reader.createLibrary('Favourites');
  reader.setBookLibrary(saved.id, library.id, true);
  reader.setChaptersRead(saved.id, ['A', 'C'], true);
  reader.setChaptersRead(saved.id, ['B'], false);
  reader.saveDownloadedChapter(saved.id, 'A', 'local only');
  reader.saveProgress(saved.id, { position: 3, total: 3, fraction: 0.45 });
  reader.saveSetting('book-settings:old', 'preferences');
  reader.saveSetting('last-open-book', 'old');
  reader.recordBookOpened(saved.id, saved);
  const plan = reader.planMigration(saved.id, target);
  assert.equal(plan.downloads, 1);
  assert.equal(plan.unmatched, 0);
  assert.equal(plan.progress.total, 4);
  assert.equal(reader.downloadedChapter(saved.id, 'A'), 'local only');
  reader.migrateNovel(saved.id, target);
  assert.equal(reader.savedNovel('old'), undefined);
  assert.equal(reader.downloadedChapter(saved.id, 'A'), undefined);
  assert.equal(reader.downloadedChapter(target.id, 'new-A'), undefined);
  assert.deepEqual({ ...reader.progressFor(target.id) }, { position: 3, total: 4, fraction: 0.45 });
  assert.deepEqual(Object.fromEntries(reader.chapterReadStates(target.id)), {
    'new-A': true, 'new-b': false, 'new-C': true,
  });
  assert.equal(reader.setting('book-settings:new'), 'preferences');
  assert.equal(reader.setting('last-open-book'), 'new');
  assert.equal(reader.readingHistory()[0].novel.id, 'new');
  assert.equal(reader.libraryMemberships()[0].bookId, 'new');
  assert.equal(reader.libraryMemberships()[0].libraryId, library.id);
  db.close();
});

test('a partial feed cannot shift read marks to unrelated chapters by position', () => {
  const db = new DatabaseSync(':memory:');
  const reader = openReader(db);
  const source = { id: 'feed', royalRoad: { fictionId: '1' },
    chapters: [{ id: '9', title: 'Nine' }, { id: '10', title: 'Ten' }] };
  const target = { id: 'edition', chapters: [{ id: 'a', title: 'Ten' }, { id: 'b', title: 'Other' }] };
  reader.saveNovel(source);
  reader.setChaptersRead(source.id, ['9'], true);
  reader.saveProgress(source.id, { position: 2, total: 2, fraction: 0.2 });
  const plan = reader.planMigration(source.id, target);
  assert.equal(plan.unmatched, 1);
  assert.equal(plan.positional, false);
  reader.migrateNovel(source.id, target);
  assert.equal(reader.progressFor(target.id).position, 1);
  assert.equal(reader.chapterReadStates(target.id).size, 0);
  db.close();
});

test('migration refuses collisions and rolls back all changes if removal fails', () => {
  const db = new DatabaseSync(':memory:');
  const reader = openReader(db);
  const original = { id: 'original', chapters: [{ id: '1', title: 'Story' }] };
  reader.saveNovel(original);
  reader.saveNovel({ ...original, id: 'existing' });
  reader.saveDownloadedChapter(original.id, '1', 'original text');
  for (const id of ['original', 'existing']) {
    assert.throws(() => reader.migrateNovel(original.id, { ...original, id }), /already/);
  }
  db.exec("CREATE TRIGGER fail BEFORE DELETE ON online_books BEGIN SELECT RAISE(ABORT, 'write failed'); END");
  assert.throws(() => reader.migrateNovel(original.id, { ...original, id: 'replacement' }), /write failed/);
  assert.equal(reader.savedNovel('replacement'), undefined);
  assert.equal(reader.downloadedChapter(original.id, '1'), 'original text');
  assert.equal(reader.savedNovel('existing').id, 'existing');
  db.close();
});

test('volume labels disambiguate repeated chapter names across reordered editions', () => {
  const db = new DatabaseSync(':memory:');
  const reader = openReader(db);
  const edition = (id, volumes) => ({ id, chapters: volumes.map((volume, index) => ({
    id: id + index, volume, title: 'Prologue',
  })) });
  const original = edition('old', ['Winter', 'Spring', 'Summer']);
  reader.saveNovel(original);
  reader.saveProgress(original.id, { position: 2, total: 3, fraction: 0.4 });
  reader.setChaptersRead(original.id, ['old0', 'old2'], true);
  const target = edition('new', ['SPRING', ' Winter ', 'Autumn']);
  const plan = reader.planMigration(original.id, target);
  assert.equal(plan.progress.position, 1);
  assert.equal(plan.unmatched, 1);
  assert.equal(plan.positional, false);
  assert.deepEqual(Object.fromEntries(plan.states), { new1: true });
  db.close();
});
