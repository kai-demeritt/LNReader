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
    runSync: (sql, ...values) => db.prepare(sql).run(...values),
    getFirstSync: (sql, ...values) => db.prepare(sql).get(...values),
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
