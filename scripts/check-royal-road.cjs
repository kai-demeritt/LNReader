// Optional offline compatibility check. Never load arbitrary code in a Node VM.
// Only the reviewed upstream revision is accepted. All responses are synthetic.
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const { runInNewContext } = require('node:vm');
const { transformSync } = require('esbuild');
const load = require('../test-support/ts-module');
const source = readFileSync(process.argv[2]);
const hash = createHash('sha256').update(source).digest('hex');
const typescript = '19a26aaf3aa4509ace685687e07d3a7913721edd7496317d907e30e195fc7d4a';
const published = '2cfd37d857de9a0e9c70779734e43a3dc2b11c0ea5e49da044dd08b84a516107';
assert([typescript, published].includes(hash), 'Unexpected upstream revision');
require('./build-worker.cjs');
const worker = require('../src/worker.generated.js');
const code = hash === published ? source.toString()
  : transformSync(source.toString(), { loader: 'ts', format: 'cjs' }).code;
const { scriptSource } = load('development-plugins', {
  './ExtensionExecutor': {}, './chapter-markup': load('chapter-markup', { htmlparser2: require('htmlparser2') }),
});
const fixtures = {
  popularNovels: '<div class="fiction-list-item"><figure><a href="/fiction/42/test"><img src="/cover.png" alt="Test"></a></figure></div>',
  parseNovel: '<h1>Test</h1><a href="/profile/1">Author</a><script>window.chapters = [{"title":"First","volumeId":1,"url":"/fiction/42/test/chapter/7/first"},{"title":"Second","volumeId":2,"url":"/fiction/42/test/chapter/8/second"}];window.volumes = [{"id":1,"title":"Winter"},{"id":2,"title":"Spring"}];</script>',
  parseChapter: '<div class="chapter-content"><p>Fixture text.</p></div>',
};
fixtures.searchNovels = fixtures.popularNovels;

async function call(method, args, storage) {
  let receive, result, requests = 0;
  const self = {
    addEventListener(_, handler) { receive = handler; },
    postMessage(message) {
      if (message.type !== 'request') {
        result = message;
        return;
      }
      assert.equal(++requests, 1);
      assert.equal(new URL(message.url).origin, 'https://www.royalroad.com');
      assert.equal(message.options.method, 'GET');
      if (method === 'popularNovels' && args[0] === 2) {
        const params = new URL(message.url).searchParams;
        assert.equal(params.get('page'), '2');
        assert.equal(params.get('orderBy'), 'rating');
        assert.equal(params.get('tagsAdd'), 'action');
        assert.equal(params.get('tagsRemove'), 'adventure');
      }
      const value = { text: fixtures[method], url: message.url, status: 200 };
      void receive({ data: { type: 'response', request: message.request, value } });
    },
  };
  runInNewContext(worker, { self, URL, URLSearchParams, FormData, Headers, Response, TextDecoder, TextEncoder, AbortController });
  await receive({ data: { type: 'run', code, method, args, storage } });
  assert.equal(result.type, 'result', result.error);
  return result.value;
}

async function check() {
  const metadata = await call('validate', []);
  const filters = load('browse-filters').browseFilters(metadata.filters);
  assert.ok(filters.some(item => item.key === 'orderBy' && item.type === 'Picker'));
  assert.ok(filters.some(item => item.key === 'genres' && item.type === 'XCheckbox'));
  const adapter = scriptSource((path, title) => ({ plugin: { path }, title }), call);
  const [popular] = await adapter.search('');
  await adapter.search('', 2, { orderBy: 'rating', genres: { include: ['action'], exclude: ['adventure'] } });
  const [match] = await adapter.search('test');
  assert.equal(popular.plugin.path, 'fiction/42');
  assert.equal(match.plugin.path, popular.plugin.path);
  const book = await adapter.details(match);
  assert.equal(book.author, 'Author');
  assert.equal(book.chapters[0].title, 'First');
  assert.equal(book.chapters[0].volume, undefined);
  const volumes = scriptSource((path, title) => ({ plugin: { path }, title }),
    (method, args) => call(method, args, JSON.stringify({ enableVol: true })));
  const grouped = await volumes.details(match);
  assert.deepEqual(Array.from(grouped.chapters, chapter => chapter.volume), ['Winter', 'Spring']);
  assert.deepEqual(Array.from(grouped.chapters, chapter => chapter.id), Array.from(book.chapters, chapter => chapter.id));
  assert.match(await adapter.chapter(book, book.chapters[0]), /<p>Fixture text\.<\/p>/);
  console.log('Royal Road fixture passed: validation, filtered browse, search, details, volumes and chapter.');
}
check().catch(error => { console.error(error.message); process.exitCode = 1; });
