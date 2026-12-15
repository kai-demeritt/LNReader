const test = require('node:test');
const assert = require('node:assert/strict');
const sample = require('../src/bundled-plugins/lnreader-samples').default;
const [manifest] = require('../assets/sources/plugins.min.json');

test('the bundled source matches the index and can open each demo chapter offline', async () => {
  for (const field of ['name', 'id', 'site', 'version']) assert.equal(sample[field], manifest[field]);
  const books = await sample.popularNovels(1);
  assert.equal(books.length, 1);
  assert.deepEqual(await sample.searchNovels('lantern', 1), books);
  const story = await sample.parseNovel(books[0].path);
  assert.equal(story.chapters.length, 2);
  for (const chapter of story.chapters) {
    assert.match(await sample.parseChapter(chapter.path), /^<p>.+<\/p>$/s);
  }
});
