const test = require('node:test');
const assert = require('node:assert/strict');
const { httpHost, serverAddress } = require('../src/kavita-address');

test('default builds accept HTTPS with a port and base path', () => {
  assert.equal(serverAddress(' https://books.example:5000/base/ ', httpHost(), URL), 'https://books.example:5000/base');
  for (const url of ['http://books.example', 'https://user:pass@books.example', 'https://books.example?key=x', 'https://books.example#x']) {
    assert.throws(() => serverAddress(url, httpHost(), URL));
  }
});

test('private builds allow HTTP for exactly one configured host', () => {
  const host = httpHost(' Books.Example ');
  assert.equal(serverAddress('books.example', host, URL), 'http://books.example');
  assert.equal(serverAddress('http://books.example:5000', host, URL), 'http://books.example:5000');
  for (const url of ['http://sub.books.example', 'http://books.example.invalid', 'http://books.example@other.example']) {
    assert.throws(() => serverAddress(url, host, URL));
  }
});

test('invalid host overrides never reach generated native configuration', () => {
  for (const value of ['https://example.org', '*.example.org', 'host:5000', 'test..example', 'host</domain>', 'a,b']) {
    assert.throws(() => httpHost(value));
  }
});
