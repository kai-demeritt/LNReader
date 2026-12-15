const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../test-support/ts-module');
const policy = load('extension-policy');
const { parseIndex, parseCatalog, plainChapter } = policy;
const base = 'https://press.example/repo/index.json';
const entry = { id: 'one', name: 'Press', version: '1.0', lnreaderCatalog: './catalog.json' };
const chapter = { id: 'a', title: 'A', text: '<script>unsafe()</script>' };
const catalog = { version: 1, books: [{ id: 'b', title: 'Book', chapters: [chapter] }] };

test('repository identity survives upgrades and cannot shadow another publisher', () => {
  const first = parseIndex([entry], base).plugins[0];
  assert.equal(first.url, 'https://press.example/repo/catalog.json');
  assert.equal(first.id, parseIndex([{ ...entry, version: '2' }], base).plugins[0].id);
  assert.notEqual(first.id, parseIndex([entry], base + '2').plugins[0].id);
  assert.throws(() => parseIndex([entry, entry], base), /Duplicate/);
  assert.equal(parseIndex([{ ...entry, rating: 'general', isNSFW: true }], base).plugins[0].rating, 'mature');
});

test('catalog entries cannot dispatch JavaScript or embed active HTML', () => {
  const local = parseIndex({ id: 'offline', name: 'Local', ...catalog }).plugins[0];
  assert.equal(local.kind, 'catalog');
  assert.equal(plainChapter(JSON.parse(local.inline).books[0].chapters[0].text), '<p>&lt;script&gt;unsafe()&lt;/script&gt;</p>');
  assert.throws(() => parseCatalog({ ...catalog, books: [...catalog.books, ...catalog.books] }), /Duplicate/);
  assert.throws(() => parseIndex({ id: 'a', name: 'A', sources: [entry] }), /File imports/);
});

test('network grants only permit the exact HTTPS origin', () => {
  for (const target of ['http://press.example', 'https://press.example:555', '//other.example', 'file:///x',
    'https://user@press.example/x', 'https://press.example.evil.org', 'data:text/html,x']) {
    assert.throws(() => parseIndex([{ ...entry, lnreaderCatalog: target }], base));
    assert.throws(() => policy.sameOrigin(target, base));
  }
});

test('transport strips credentials, refuses redirects and enforces limits on streamed data', async () => {
  let redirected = false;
  const { extensionRequest } = load('extension-http', {
    './extension-policy': policy, 'expo/fetch': { fetch: async (url, options) => {
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      return { url, redirected, headers: new Headers(), body: new Response('abcdef').body, status: 200 };
    } },
  });
  await assert.rejects(extensionRequest(base, base, undefined, 3), /too large/);
  redirected = true;
  await assert.rejects(extensionRequest(base, base), /redirects/);
});
