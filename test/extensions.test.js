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

function reader() {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const storage = load('reader-state', { 'expo-sqlite': { openDatabaseSync: () => ({
    execSync: sql => db.exec(sql),
    runSync: (sql, ...args) => db.prepare(sql).run(...args),
    getFirstSync: (sql, ...args) => db.prepare(sql).get(...args),
    getAllSync: (sql, ...args) => db.prepare(sql).all(...args),
    withTransactionSync: fn => fn(),
  }) } });
  const responses = new Map();
  const dependencies = {
    './extension-executor': {},
    './extension-policy': policy,
    './reader-state': storage,
    './extension-http': { sourceText: async url => {
      assert(responses.has(url), 'Unexpected network request');
      const body = responses.get(url);
      return typeof body === 'string' ? body : JSON.stringify(body);
    } },
  };
  function start() {
    const manager = load('plugin-repositories', dependencies);
    const { pluginSource, checkReadingAccess, loadCover } = load('plugin-runtime', {
      './chapter-markup': load('chapter-markup', { htmlparser2: require('htmlparser2') }),
      ...dependencies, './plugin-repositories': manager, 'base64-js': require('base64-js'),
    });
    return { manager, pluginSource, checkReadingAccess, loadCover };
  }
  return { start, responses, db, storage };
}

test('file repository → install → restart → search → offline chapter → block → uninstall', async t => {
  const { db, start } = reader();
  t.after(() => db.close());
  const { manager } = start();
  const [repo] = manager.importLocalRepository(JSON.stringify({
    id: 'local', name: 'Test', sources: [{ ...entry, rating: 'general', catalog }],
  })).repositories;
  const id = repo.plugins[0].id;
  await manager.enablePlugin(id, repo.url);
  manager.removePluginRepository(repo.url);
  const restarted = start();
  const source = restarted.pluginSource(id);
  const [novel] = await source.search('book');
  assert.equal(novel.title, 'Book');
  assert.match(await source.chapter(novel, novel.chapters[0]), /&lt;script/);
  assert.equal(restarted.manager.pluginSettings().enabled[0], id);
  restarted.checkReadingAccess(novel.plugin);
  manager.blockPlugin(id, true);
  assert.throws(() => restarted.checkReadingAccess(novel.plugin), /restricted/);
  await assert.rejects(source.search(''), /restricted/);
  manager.blockPlugin(id, false);
  manager.disablePlugin(id);
  restarted.checkReadingAccess(novel.plugin);
  await assert.rejects(source.search(''), /Install/);
});

test('updates require approval, fail atomically and cannot enable scripts in release', async t => {
  const { db, start, responses } = reader();
  t.after(() => db.close());
  const { manager, pluginSource } = start();
  const url = 'https://press.example/repo/catalog.json';
  responses.set(base, [entry]);
  responses.set(url, catalog);
  const [repo] = (await manager.importPluginRepository(base)).repositories;
  const id = repo.plugins[0].id;
  await assert.rejects(manager.enablePlugin(id, base), /restricted/);
  manager.setAdultAccess(true);
  await manager.enablePlugin(id, base);
  const [original] = await pluginSource(id).search('');
  responses.set(base, [{ ...entry, version: '2' }]);
  responses.set(url, {});
  await manager.importPluginRepository(base);
  await assert.rejects(manager.enablePlugin(id, base), /catalog/);
  assert.equal(manager.pluginSettings().installed[id].version, '1.0');
  responses.set(url, catalog);
  await manager.enablePlugin(id, base);
  assert.equal(manager.pluginSettings().installed[id].version, '2');
  assert.equal((await pluginSource(id).search(''))[0].id, original.id);
  responses.set(base, [{ ...entry, lnreaderCatalog: undefined, url: './script.js', site: base }]);
  await manager.importPluginRepository(base);
  await assert.rejects(manager.enablePlugin(id, base), /restricted/);
  manager.setAdultAccess(false);
  await assert.rejects(pluginSource(id).search(''), /restricted/);
});

test('extension storage is scoped, bounded and erased when permissions change or a package is removed', t => {
  const { db, storage: store } = reader();
  t.after(() => db.close());
  store.replaceExtension('first', '{}', 'payload');
  store.replaceExtension('second', '{}', 'payload');
  assert.throws(() => store.writeExtensionStorage('first', 'private'));
  assert.throws(() => store.writeExtensionStorage('first', '[]'));
  store.writeExtensionStorage('first', '{"item":"private"}');
  assert.equal(store.readExtensionStorage('second'), undefined);
  assert.throws(() => store.writeExtensionStorage('second', 'x'.repeat(32769)), /limit/);
  store.replaceExtension('first', '{}', 'update');
  assert.equal(store.readExtensionStorage('first'), undefined);
  store.writeExtensionStorage('first', '{"item":"new"}');
  store.forgetExtension('first');
  assert.equal(store.readExtensionStorage('first'), undefined);
});

test('a mixed LNReader index skips scripts without a fixed HTTPS site', () => {
  const script = { id: 'script', name: 'Remote', version: '1', url: './entry.js', site: base };
  const result = parseIndex([script, { ...script, id: 'unset', site: '' },
    { ...script, id: 'insecure', site: 'http://press.example' }], base);
  assert.equal(result.skipped, 2);
  assert.equal(result.plugins.length, 1);
  assert.equal(result.plugins[0].kind, 'script');
});

test('HTTPS XHTML chapters retain text formatting and discard active content', async t => {
  const { db, start, responses } = reader();
  t.after(() => db.close());
  const { manager, pluginSource } = start();
  const external = { id: 'one', title: 'I', url: 'one.xhtml', format: 'xhtml' };
  const data = { version: 1, books: [{ id: 'work', title: 'Work', chapters: [external] }] };
  responses.set(base, [{ ...entry, rating: 'general' }]);
  responses.set(new URL('./catalog.json', base).href, data);
  responses.set(new URL('one.xhtml', base).href,
    '<html><head><title>Duplicate</title></head><body><p onclick="x">The <i>text</i></p><script>bad()</script></body></html>');
  const [repo] = (await manager.importPluginRepository(base)).repositories;
  const id = repo.plugins[0].id;
  await manager.enablePlugin(id, base);
  const source = pluginSource(id);
  const [book] = await source.search('');
  assert.equal(await source.chapter(book, book.chapters[0]), '<p>The <i>text</i></p>');
  assert.throws(() => parseCatalog(data), /Local catalogs/);
  external.url = 'https://other.example/one.xhtml';
  assert.throws(() => parseCatalog(data, base), /another host/);
  external.format = 'javascript';
  assert.throws(() => parseCatalog(data, base), /format/);
});

test('the native broker accepts only approved origins, methods and bounded text', async () => {
  const permissions = { origins: ['https://cdn.example'], post: true };
  const entry = parseIndex([{ id: 's', name: 'Source', version: '1', url: 's.js', site: base, permissions }], base).plugins[0];
  const options = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"q":"test"}' };
  const target = 'https://cdn.example/search';
  let calls = 0;
  const { extensionRequest } = load('extension-http', {
    './extension-policy': policy, 'expo/fetch': { fetch: async (url, request) => {
      calls++;
      assert.equal(url, target);
      assert.equal(request.method, 'POST');
      assert.equal(request.credentials, 'omit');
      assert.equal(request.body, options.body);
      assert.equal(request.headers['content-type'], 'application/json');
      return new Response('ok');
    } },
  });
  const send = (url, grant) => extensionRequest(url, base, undefined, undefined, grant);
  await send(target, { ...entry, options });
  await assert.rejects(send(target, { options }), /another host/);
  await assert.rejects(send(base, { options }), /not approved/);
  await assert.rejects(send('https://cdn.example.attacker.test/', { ...entry, options }), /another host/);
  for (const invalid of [
    { headers: { Cookie: 'test' } }, { headers: { Authorization: 'token' } },
    { headers: { Accept: 'text/plain\r\nX-Injection: true' } },
    { ...options, body: 'x'.repeat(32769) }, { method: 'DELETE' }, { method: 'GET', body: 'test' },
  ]) await assert.rejects(send(target, { ...entry, options: invalid }));
  assert.equal(calls, 1);
});

test('multipart grants allow duplicate text fields but reject file objects and header injection', () => {
  const options = { method: 'POST', form: [['tags[]', 'one'], ['tags[]', 'two']] };
  const request = policy.requestOptions(options, true);
  assert.deepEqual(request.body.getAll('tags[]'), ['one', 'two']);
  assert.throws(() => policy.requestOptions(options), /method/);
  for (const form of [
    [['file', { uri: 'file:///local' }]], [['abc"\r\nInjected', 'x']], [['a', 'x'.repeat(32768)]],
    Array(65).fill(['tag', 'x']),
  ]) assert.throws(() => policy.requestOptions({ method: 'POST', form }, true));
  assert.throws(() => policy.requestOptions({ ...options, body: 'x' }, true));
  assert.throws(() => policy.requestOptions({ ...options, method: 'GET' }, true));
});

test('Community site and POST consent belong to one installation and resets on reinstall', async () => {
  const settings = new Map();
  const packages = new Map();
  const manager = load('plugin-repositories', {
    './extension-policy': policy,
    './extension-executor': { runExtension: async () => true },
    './extension-http': { sourceText: async url => url === base ? JSON.stringify([
      { id: 'a', name: 'A', version: '1', site: base, url: 'a.js', rating: 'general' },
      { id: 'b', name: 'B', version: '1', site: base, url: 'b.js', rating: 'general' },
    ]) : 'fixture' },
    './reader-state': {
      setting: key => settings.get(key),
      saveSetting: (key, value) => settings.set(key, value),
      extensionManifests: () => Array.from(packages.values()),
      replaceExtension: (key, manifest) => packages.set(key, { manifest }),
    },
  }, { EXPO_PUBLIC_LNREADER_EDITION: 'community' });
  const [repo] = (await manager.importPluginRepository(base)).repositories;
  const [a, b] = repo.plugins;
  const review = { entry: a, additional: ['https://api.example'] };
  await manager.enablePlugin(a.id, base, true, review);
  await assert.rejects(manager.enablePlugin(a.id, base, true, { ...review, entry: b }), /changed/);
  await assert.rejects(manager.enablePlugin(a.id, base, true, { entry: a, additional: ['https://*.example'] }));
  const both = await manager.enablePlugin(b.id, base);
  assert.equal(both.installed[a.id].allowPost, true);
  assert.equal(both.installed[b.id].allowPost, false);
  assert.deepEqual([...both.installed[a.id].origins], ['https://api.example']);
  assert.equal(both.installed[b.id].origins, undefined);
  assert.equal(both.repositories[0].plugins[0].origins, undefined);
  const fresh = (await manager.enablePlugin(a.id, base, false)).installed[a.id];
  assert.equal(fresh.allowPost, false);
  assert.equal(fresh.origins, undefined);
});

test('only reviewed switch keys can change a script’s local preferences', async t => {
  const { db, storage } = reader();
  t.after(() => db.close());
  const manager = load('plugin-repositories', {
    './extension-policy': policy,
    './extension-executor': { runExtension: async () => ({ switches: [
      { key: 'showNotes', label: 'Include notes', initial: true },
      { key: 'bad', label: 'Invisible\u202e' }, { key: '__proto__', label: 'Invalid key' },
    ] }) },
    './extension-http': { sourceText: async url => url === base ? JSON.stringify([
      { id: 'notes', name: 'Notes', version: '1', site: base, url: 'script.js', rating: 'general' },
    ]) : 'fixture' },
    './reader-state': storage,
  }, { EXPO_PUBLIC_LNREADER_EDITION: 'community' });
  const [repo] = (await manager.importPluginRepository(base)).repositories;
  const id = repo.plugins[0].id;
  const plugin = (await manager.enablePlugin(id, base)).installed[id];
  assert.equal(plugin.switches.length, 1);
  const [option] = plugin.switches;
  assert.equal(manager.switchValue(id, option), true);
  storage.writeExtensionStorage(id, '{"other":42}');
  manager.changePluginSwitch(id, option.key, false);
  assert.deepEqual(JSON.parse(storage.readExtensionStorage(id)), { other: 42, showNotes: false });
  assert.throws(() => manager.changePluginSwitch(id, 'other', true));
  manager.blockPlugin(id, true);
  assert.throws(() => manager.changePluginSwitch(id, option.key, true));
  manager.blockPlugin(id, false);
  await manager.enablePlugin(id, base);
  assert.equal(manager.switchValue(id, option), true);
});

test('binary POST requires an approved origin and one bounded gRPC-Web frame', async () => {
  const url = 'https://api.example/chapter';
  const headers = { 'content-type': 'application/grpc-web+proto' };
  const frame = [0, 0, 0, 0, 3, 0, 128, 255];
  const options = { method: 'POST', headers, frame };
  const grant = { origins: ['https://api.example'], allowPost: true, options };
  let calls = 0;
  const { extensionRequest } = load('extension-http', {
    './extension-policy': policy,
    'expo/fetch': { fetch: async (target, request) => {
      calls++;
      assert.equal(target, url);
      assert.equal(request.credentials, 'omit');
      assert.equal(request.redirect, 'error');
      assert.deepEqual([...request.body], frame);
      return new Response(Uint8Array.from(frame));
    } },
  });
  const send = override => extensionRequest(url, base, undefined, undefined, { ...grant, ...override });
  await assert.rejects(send({ allowPost: false }), /method/);
  await assert.rejects(send({ origins: [] }), /another host/);
  for (const override of [
    { form: [] }, { body: '' }, { method: 'GET' }, { headers: {} }, { frame: undefined },
    { frame: [128, 0, 0, 0, 0] }, { frame: [0, 0, 0, 0, 2, 255] },
    { frame: [0, 0, 0, 0, 1, -1] }, { frame: [0, 0, 0, 0, 1, 256] },
    { frame: [0, 0, 0, 0, 1, 0.5] }, { frame: [0, 0, 0, 127, 252, ...Array(32764).fill(0)] },
  ]) await assert.rejects(send({ options: { ...options, ...override } }), /gRPC-Web/);
  const response = await send({});
  assert.equal(response.binary, true);
  assert.deepEqual([...response.bytes], frame);
  assert.equal(calls, 1);
});

test('extra sites must be distinct, exact HTTPS origins within the installation limit', () => {
  const plugin = { kind: 'script', site: base, origins: ['https://cdn.example'] };
  const add = (...extra) => policy.installationOrigins(plugin, extra);
  assert.deepEqual([...add('https://api.example/', 'https://static.example:8443')],
    ['https://cdn.example', 'https://api.example', 'https://static.example:8443']);
  for (const value of ['https://press.example', 'https://cdn.example', 'http://other.example',
    'https://*.example', 'https://a.example/../', 'https://a.example?test', 'https://a.example#',
    'https://user@a.example', 'https://a.example/path', 'https://a.example:443', 'https://0x7f000001']) {
    assert.throws(() => add(value));
  }
  assert.throws(() => add('https://a.example', 'https://a.example'), /already/);
  assert.throws(() => add('https://a.example', 'https://b.example', 'https://c.example'), /three/);
  assert.throws(() => policy.installationOrigins({ kind: 'catalog' }, ['https://a.example']), /Catalog/);
  assert.throws(() => policy.approvedUrl('https://other.example/private?secret=1', base),
    error => error.message.endsWith('Blocked https://other.example'));
});

test('failed connections do not expose platform diagnostics in extension errors', async () => {
  const { extensionRequest } = load('extension-http', {
    './extension-policy': policy,
    'expo/fetch': { fetch: async () => { throw new TypeError('UnknownHostException: private hostname'); } },
  });
  await assert.rejects(extensionRequest(base, base), { message: 'Could not connect to this source.' });
});

test('offline covers follow library membership, source changes and the current artwork reference', t => {
  const { db, storage: store } = reader();
  t.after(() => db.close());
  const plugin = { id: 'first', isolated: true, path: 'story' };
  const book = { id: 'story', plugin, cover: 'cover-a', chapters: [{ id: '1' }] };
  const save = () => store.saveExtensionCover(book.id, plugin.id, book.cover, 'image');
  const read = () => store.savedExtensionCover(book.cover)?.uri;
  store.replaceExtension(plugin.id, '{}', 'script');
  store.replaceExtension('second', '{}', 'other');
  save();
  assert.equal(read(), undefined);
  store.saveNovel(book);
  store.saveExtensionCover(book.id, 'second', book.cover, 'wrong source');
  assert.equal(read(), undefined);
  save();
  assert.equal(read(), 'image');
  store.refreshScriptChapters(book, { ...book, title: 'renamed' });
  assert.equal(read(), 'image');
  store.refreshScriptChapters(book, { ...book, cover: 'cover-b' });
  save();
  assert.equal(read(), undefined);
  store.refreshScriptChapters({ ...book, cover: 'cover-b' }, book);
  save();
  store.replaceExtension('second', '{}', 'unrelated update');
  assert.equal(read(), 'image');
  store.replaceExtension(plugin.id, '{}', 'update');
  assert.equal(read(), undefined);
  save();
  store.removeBookData(book.id);
  save();
  assert.equal(read(), undefined);
  store.saveNovel(book);
  save();
  assert.equal(read(), 'image');
  store.forgetExtension(plugin.id);
  save();
  assert.equal(read(), undefined);
});

test('a restarted reader uses offline artwork only while the source and host are allowed', async t => {
  const { db, start, storage, responses } = reader();
  t.after(() => db.close());
  responses.set(base, [{ ...entry, rating: 'general' }]);
  responses.set(new URL(entry.lnreaderCatalog, base).href, {
    ...catalog, books: [{ ...catalog.books[0], cover: 'cover.png' }],
  });
  const { manager, pluginSource } = start();
  const [repo] = (await manager.importPluginRepository(base)).repositories;
  const id = repo.plugins[0].id;
  await manager.enablePlugin(id, base);
  const [book] = await pluginSource(id).search('');
  storage.saveNovel(book);
  storage.saveExtensionCover(book.id, id, book.cover, 'image');
  const { loadCover } = start();
  const signal = new AbortController().signal;
  assert.equal((await loadCover(book.cover, signal)).uri, 'image');
  manager.blockPlugin(id, true);
  await assert.rejects(loadCover(book.cover, signal), /restricted/);
  manager.blockPlugin(id, false);
  const other = 'extension-cover:' + JSON.stringify([id, 'https://other.example/cover.png']);
  await assert.rejects(loadCover(other, signal), /another host/);
  manager.disablePlugin(id);
  await assert.rejects(loadCover(book.cover, signal), /Install/);
});

test('catalog sources retain named volumes across installation and restart', async t => {
  const { db, start } = reader();
  t.after(() => db.close());
  const { manager } = start();
  const data = { ...catalog, id: 'press', name: 'Press', rating: 'general',
    books: [{ ...catalog.books[0], chapters: [{ ...chapter, volume: 'Winter' }] }] };
  const [repo] = manager.importLocalRepository(JSON.stringify(data)).repositories;
  const id = repo.plugins[0].id;
  await manager.enablePlugin(id, repo.url);
  const [book] = await start().pluginSource(id).search('');
  assert.equal(book.chapters[0].volume, 'Winter');
  data.books[0].chapters[0].volume = 'bad\u202e';
  assert.throws(() => parseIndex(data), /volume name/);
});

test('a generated multi-source file installs offline and a bad rebuild preserves the last index', async t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const kit = require('../scripts/extension.cjs');
  const parent = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'lnreader-kit-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const root = path.join(parent, 'press');
  kit.initialize(root);
  kit.add(root, 'stories', 'catalog');
  kit.add(root, 'novels', 'catalog');
  assert.throws(() => kit.add(root, 'stories', 'script'), /EEXIST/);
  assert.throws(() => kit.add(root, '../escape', 'catalog'), /lowercase/);
  assert.deepEqual(kit.build(root), ['index.json']);
  const index = () => fs.readFileSync(path.join(root, 'dist', 'index.json'), 'utf8');
  const previous = index();
  const { db, start } = reader();
  t.after(() => db.close());
  const { manager } = start();
  const [repo] = manager.importLocalRepository(previous).repositories;
  assert.equal(repo.plugins.length, 2);
  for (const { id } of repo.plugins) {
    await manager.enablePlugin(id, repo.url);
    const source = start().pluginSource(id);
    const [book] = await source.search('first');
    assert.match(await source.chapter(book, book.chapters[0]), /your own writing/);
  }
  const file = path.join(root, 'sources', 'stories', 'catalog.json');
  fs.writeFileSync(file, JSON.stringify({ ...catalog, books: [...catalog.books, ...catalog.books] }));
  assert.throws(() => kit.build(root), /Duplicate/);
  assert.equal(index(), previous);
});
