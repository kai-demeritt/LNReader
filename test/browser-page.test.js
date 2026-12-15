const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../test-support/ts-module');
const policy = load('extension-policy');
const { browserCopy, matchesPage, maxPageSize } = load('browser-page', {
  './extension-policy': policy, htmlparser2: require('htmlparser2'),
});
const page = 'https://books.example/read/1';

test('browser navigation stays on the approved page, allowing only fragment changes', () => {
  assert.equal(matchesPage(page + '#heading', page), true);
  for (const url of ['/read/1', 'http://books.example/read/1', 'https://books.example.attacker.test/read/1',
    'https://user@books.example/read/1', page + '?token=1', page + '2', 'data:text/plain,hello',
    'file:///local', 'javascript:alert(1)', 'intent://open']) assert.equal(matchesPage(url, page), false);
});

test('page copy keeps chapter markup without controls, active content or private link parameters', () => {
  const copy = browserCopy(`<head><title>Secret</title></head>
    <form><input value="Secret"><textarea>Secret</textarea></form>
    <article class="chapter" onclick="Secret"><script>Secret</script><p>Hello &amp; goodbye</p>
    <p hidden>Secret</p><p aria-hidden="true">Secret</p><p style="display:none">Secret</p>
    <div contenteditable>Secret</div><iframe>Secret</iframe><svg>Secret</svg>
    <a href="/next?key=Secret#Secret" data-token="Secret">Next</a>
    <img src="https://images.example/Secret"><a href="javascript:Secret">Other</a></article>`, page);
  assert.equal(copy.text, 'Hello & goodbye Next Other');
  assert.match(copy.html, /<article class="chapter">/);
  assert.match(copy.html, /href="https:\/\/books.example\/next"/);
  assert.doesNotMatch(copy.html, /Secret|script|onclick|iframe|textarea|data-token|input/);
});

test('browser copies enforce input, output, depth and empty-page limits', () => {
  assert.throws(() => browserCopy('a'.repeat(maxPageSize + 1), page), /large/);
  assert.throws(() => browserCopy('& '.repeat(100000), page), /large/);
  assert.throws(() => browserCopy('<p hidden>test</p>', page), /readable/);
  assert.throws(() => browserCopy('<div>'.repeat(100) + 'a', page), /complex/);
});
