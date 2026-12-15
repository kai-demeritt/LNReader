const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../test-support/ts-module');
const { readingPosition } = load('library', {
  'expo-document-picker': {}, 'expo-file-system': { Directory: class {}, Paths: {} },
  'base64-js': {}, 'pdf-lib': {}, './epub': {}, './reader-state': {},
  './kavita': { isLegacyKavitaSeries: novel => novel?.series },
});

test('online progress uses the current list after a filter change or catalog refresh', () => {
  const saved = { position: 14, total: 14 };
  const work = { online: { chapters: Array(13) } };
  assert.equal(readingPosition(work, saved), 'Chapter 13 of 13');
  work.online.chapters = Array(15);
  assert.equal(readingPosition(work, saved), 'Chapter 14 of 15');
  work.online.chapters = [];
  assert.equal(readingPosition(work, saved), 'Chapter 14 of 14');
  assert.equal(readingPosition({ format: 'pdf' }, saved), 'Page 14 of 14');
  assert.equal(readingPosition({ online: { series: true, chapters: Array(6) } }, saved), 'Book 6 of 6');
  assert.equal(readingPosition(work), 'Unread');
});
