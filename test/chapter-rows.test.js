const test = require('node:test');
const assert = require('node:assert/strict');
const { chapterRows } = require('../test-support/ts-module')('chapter-rows');

test('collapsing a volume leaves every later chapter at its original reading index', () => {
  const chapters = ['Winter', 'Winter', 'Spring', undefined, 'Spring'].map((volume, index) =>
    ({ id: String(index), title: 'Story', volume }));
  const rows = chapterRows(chapters, new Set([0]));
  const groups = rows.filter(row => row.kind === 'volume');
  assert.deepEqual(Array.from(groups, row => [row.title, row.count, row.expanded]), [
    ['Winter', 2, false], ['Spring', 1, true], ['Other chapters', 1, true], ['Spring', 1, true],
  ]);
  const visible = rows.filter(row => row.kind === 'chapter');
  assert.deepEqual(Array.from(visible, row => row.index), [2, 3, 4]);
  for (const row of visible) assert.equal(row.chapter, chapters[row.index]);
});

test('books without volume names have no extra headings or hidden chapters', () => {
  const chapters = [{ id: 'a', title: 'One' }, { id: 'b', title: 'Two' }];
  const rows = chapterRows(chapters, new Set([0]));
  assert.deepEqual(Array.from(rows, row => row.chapter), chapters);
});
