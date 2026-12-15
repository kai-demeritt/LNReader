const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('cheerio');

// Exercise the css-what override through the API exposed to source plugins.
test('plugins can extract chapters with nested selectors', () => {
  const $ = load('<ol><li><a href="/1">One</a></li><li hidden><a href="/2">Two</a></li></ol>');
  const chapters = $('ol > li:not([hidden]) a[href^="/"]');
  assert.equal(chapters.length, 1);
  assert.equal(chapters.first().text(), 'One');
  assert.equal(chapters.attr('href'), '/1');
});
