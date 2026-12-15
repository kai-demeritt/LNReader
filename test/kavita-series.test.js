const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../test-support/ts-module');

const server = 'https://fixture.invalid';

function fixture(requests, volumes) {
  return load('kavita', {
    './reader-state': {},
    './kavita-address': require('../src/kavita-address'),
    'expo-secure-store': { getItemAsync: async () => JSON.stringify({ server, authKey: 'fixture' }) },
    './epub': { maxEpubBytes: 1024, openEpub: () => ({ count: 3, author: 'M. Vale' }) },
    'expo/fetch': { fetch: async (url, options) => {
      assert.equal(new URL(url).origin, server);
      assert.equal(options.redirect, 'error');
      const path = new URL(url).pathname;
      requests.push(path);
      if (path === '/api/Search/search') return Response.json({
        series: [{ seriesId: 7, name: 'Northern Tales', format: 3 }],
      });
      if (path === '/api/Series/series-detail') return Response.json({ volumes });
      assert.equal(url, server + '/api/Download/chapter?chapterId=22');
      return new Response('fixture');
    } },
  });
}

test('Kavita series results list distinct EPUBs and only open the selected volume', async () => {
  const requests = [];
  const api = fixture(requests, [
    { chapters: [{ id: 21, titleName: 'The First Snow', format: 3 }, { id: 22, titleName: 'The Winter Crossing' }] },
    { chapters: [{ id: 22 }, { id: 23, format: 0 }] },
  ]);
  const [series] = await api.kavitaSource(server).search('winter');
  const books = await api.kavitaSeriesBooks(series);
  assert.deepEqual(requests, ['/api/Search/search', '/api/Series/series-detail']);
  assert.deepEqual(Array.from(books, book => book.title), ['The First Snow', 'The Winter Crossing']);
  const volume = await api.resolveKavitaNovel(books[1]);
  assert.equal(volume.id, series.id + ':book:22');
  assert.equal(volume.author, 'M. Vale');
  assert.deepEqual(Array.from(volume.chapters, item => item.id), ['22:0', '22:1', '22:2']);
  assert.equal(requests.length, 3);
});

test('a single EPUB saved under a series ID keeps its identity when more volumes arrive', async () => {
  const api = fixture([], [{ chapters: [{ id: 21 }, { id: 22 }] }]);
  const [series] = await api.kavitaSource(server).search('winter');
  const saved = { ...series, kavita: { ...series.kavita, bookId: 21 } };
  const books = await api.kavitaSeriesBooks(series, saved);
  assert.equal(books[0].id, saved.id);
  assert.equal(books[1].id, series.id + ':book:22');
});
