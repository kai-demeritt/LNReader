const test = require('node:test');
const assert = require('node:assert/strict');
const { runInNewContext } = require('node:vm');
const load = require('../test-support/ts-module');
require('../scripts/build-worker.cjs');
const worker = require('../src/worker.generated.js');

async function execute(code, method, args = []) {
  const messages = [];
  let receive;
  const self = {
    postMessage(message) { messages.push(message); },
    addEventListener(event, callback) { receive = callback; },
  };
  runInNewContext(worker, { self, URL, URLSearchParams, Headers, FormData, TextDecoder, TextEncoder, Response, AbortController });
  await receive({ data: { type: 'run', code, method, args } });
  return messages[0];
}

test('the browser bundle can parse HTML in a separate environment and rejects native imports', async () => {
  const code = `const {load} = require("cheerio");
    module.exports = {popularNovels(){},searchNovels(){},parseNovel(){},
      parseChapter(){return load("<p>chapter</p>")("p").text()}
    }`;
  assert.equal((await execute(code, 'parseChapter')).value, 'chapter');
  assert.match((await execute('require("expo-secure-store")', 'validate')).error, /Unsupported/);
  assert.match((await execute('module.exports = {}', 'validate')).error, /Missing extension method/);
});

test('script chapters are rebuilt with no executable markup, attributes or external media', async () => {
  const runtime = load('development-plugins', { './ExtensionExecutor': {}, './chapter-markup': load('chapter-markup', { htmlparser2: require('htmlparser2') }) });
  const source = runtime.scriptSource(() => {}, async () =>
    '<p class="a">hello &amp; <b>world</b></p><script>text</script><img src="https://invalid.example/">');
  assert.equal(await source.chapter({}, {}), '<p>hello &amp; <b>world</b></p>');
});

test('chapter pages use string page numbers and deduplicate stable paths in order', async () => {
  const runtime = load('development-plugins', { './ExtensionExecutor': {}, './chapter-markup': {} });
  const pages = [];
  const chapter = n => ({ name: 'Part ' + n, path: 'p' + n });
  let totalPages = 3;
  const source = runtime.scriptSource(() => ({}), async (method, args) => {
    if (method === 'parseNovel') return { totalPages, chapters: [chapter(1)] };
    assert.equal(method, 'parsePage');
    pages.push(args[1]);
    return { chapters: [chapter(Number(args[1]) - 1), chapter(args[1])] };
  });
  const book = { plugin: { path: 'work' } };
  const result = await source.details(book);
  assert.deepEqual(pages, ['2', '3']);
  assert.deepEqual(Array.from(result.chapters, chapter => chapter.id), ['p1', 'p2', 'p3']);
  totalPages = 51;
  await assert.rejects(source.details(book), /50/);
});

test('script browsing forwards page numbers for both popular and search lists', async () => {
  const runtime = load('development-plugins', { './ExtensionExecutor': {}, './chapter-markup': {} });
  const calls = [];
  const source = runtime.scriptSource(() => ({}), async (method, args) => {
    calls.push([method, ...args]);
    return [];
  });
  await source.search('');
  await source.search('', 2);
  await source.search(' Title ', 3);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ['popularNovels', 1, {}], ['popularNovels', 2, {}], ['searchNovels', 'Title', 3],
  ]);
});

test('Community worker sends form fields without a caller-controlled multipart boundary', async () => {
  let receive, request, result;
  const self = {
    addEventListener(_, handler) { receive = handler; },
    postMessage(message) {
      if (message.type !== 'request') { result = message; return; }
      request = message;
      void receive({ data: { type: 'response', request: message.request, value: { status: 200, text: 'ok' } } });
    },
  };
  runInNewContext(worker, { self, URL, URLSearchParams, Headers, FormData, Response, TextDecoder, TextEncoder, AbortController });
  const code = `module.exports = {popularNovels(){},searchNovels(){},parseNovel(){},
    async parseChapter() {
      const form = new FormData();
      form.append('work', '42');
      const result = await fetch('/book', { method:'post', body:form,
        headers:{ 'Content-Type':'multipart/form-data', Accept:'text/html' }});
      return result.text();
    }}`;
  await receive({ data: { type: 'run', code, method: 'parseChapter', args: [] } });
  assert.equal(result.value, 'ok');
  assert.deepEqual(JSON.parse(JSON.stringify(request.options)), {
    method: 'POST', headers: { accept: 'text/html' }, form: [['work', '42']],
  });
});

test('page review forwards only the URL and honors both sharing and cancellation', async () => {
  const code = `module.exports = { popularNovels(){}, searchNovels(){}, parseNovel(){},
    parseChapter(){return require('@libs/fetch').fetchViaWebview('/chapter', {
      waitForSelector: '#private', injectedJavaScript: 'alert(1)', method: 'POST'
    })}
  }`;
  for (const html of ['', '<p>Approved</p>']) {
    const messages = [];
    let receive;
    const self = {
      postMessage(message) { messages.push(message); },
      addEventListener(event, callback) { receive = callback; },
    };
    runInNewContext(worker, { self, URL, URLSearchParams, Headers, FormData, TextDecoder, TextEncoder, Response, AbortController });
    const running = receive({ data: { type: 'run', code, method: 'parseChapter', args: [] } });
    assert.deepEqual({ ...messages[0] }, { type: 'browser', request: 1, url: '/chapter' });
    const value = { ok: !!html, html };
    await receive({ data: { type: 'response', request: 1, value } });
    await running;
    assert.deepEqual(messages[1].value, value);
  }
});

test('binary requests respect typed array offsets and preserve non-UTF8 response bytes', async () => {
  let receive;
  const messages = [];
  const self = {
    postMessage(message) { messages.push(message); },
    addEventListener(event, callback) { receive = callback; },
  };
  runInNewContext(worker, { self, URL, URLSearchParams, Headers, FormData, TextDecoder, TextEncoder, Response, AbortController });
  const code = `module.exports = { popularNovels(){}, searchNovels(){}, parseNovel(){},
    async parseChapter(){
      const bytes = new Uint8Array([42, 0, 0, 0, 0, 2, 255, 254, 43]);
      const response = await fetch('/chapter', { method: 'POST', body: bytes.subarray(1, 8),
        headers: { 'Content-Type': 'application/grpc-web+proto' } });
      return Array.from(new Uint8Array(await response.arrayBuffer()));
    }
  }`;
  const running = receive({ data: { type: 'run', code, method: 'parseChapter', args: [] } });
  assert.deepEqual([...messages[0].options.frame], [0, 0, 0, 0, 2, 255, 254]);
  const bytes = [0, 0, 0, 0, 3, 255, 0, 128];
  const value = { status: 200, base64: Buffer.from(bytes).toString('base64') };
  await receive({ data: { type: 'response', request: 1, value } });
  await running;
  assert.deepEqual([...messages[1].value], bytes);
});

test('browse filters keep supported values, declared keys and untouched defaults across pages', async () => {
  const { browseFilters } = load('browse-filters');
  const code = `module.exports = {
    filters: {
      sort: {type:'Picker', label:'Sort', value:'new', options:[{label:'New',value:'new'},{label:'Old',value:'old'}]},
      tags: {type:'XCheckbox', label:'Tags', value:{include:[],exclude:[]}, options:[{label:'Drama',value:'drama'}]},
      author: {type:'Text', label:'Author', value:''},
      hidden: {type:'Other', label:'Internal', value:123},
    },
    popularNovels(page, {filters}) {return {page,filters}},searchNovels(){},parseNovel(){},parseChapter(){}
  }`;
  const { filters } = (await execute(code, 'validate')).value;
  assert.deepEqual(Array.from(browseFilters(filters), item => item.key), ['sort','tags','author']);
  const selection = {sort:'old', tags:{include:[],exclude:['drama']}, extra:true};
  const page = (await execute(code,'popularNovels',[2,{filters:selection}])).value;
  assert.equal(page.page, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(page.filters)), {
    sort:{type:'Picker',value:'old'}, tags:{type:'XCheckbox',value:selection.tags},
    author:{type:'Text',value:''}, hidden:{type:'Other',value:123},
  });
  assert.equal((await execute(code,'popularNovels',[1,{}])).value.filters.sort.value,'new');
});

test('invalid plugin controls and ambiguous defaults are skipped', () => {
  const { browseFilters } = load('browse-filters');
  const item = {key:'sort', label:'Order', type:'Picker', value:'a', options:[{label:'A',value:'a'}]};
  assert.equal(browseFilters([{...item,key:'constructor'}, {...item,label:'\u202eOrder'}, {...item,value:'b'},
    {...item,options:Array(129).fill(item.options[0])}, {...item,options:[...item.options,...item.options]},
    {...item,type:'XCheckbox',value:{include:['a'],exclude:['a']}}]).length,0);
});

test('plugin volume labels preserve chapter IDs and omit transport page numbers', async () => {
  const runtime = load('development-plugins', { './ExtensionExecutor': {}, './chapter-markup': {} });
  const pages = [' Winter ', '2', 3, 'Invalid\u202e', 'Spring'];
  const adapter = runtime.scriptSource(() => ({}), async () => ({
    chapters: pages.map((page, index) => ({ path: String(index), name: 'Chapter', page })),
  }));
  const { chapters } = await adapter.details({ plugin: { path: 'title' } });
  assert.deepEqual(Array.from(chapters, item => item.id), ['0', '1', '2', '3', '4']);
  assert.deepEqual(Array.from(chapters, item => item.volume), ['Winter', undefined, undefined, undefined, 'Spring']);
});

test('the generated TypeScript starter works through the Community worker and reader', async t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const kit = require('../scripts/extension.cjs');
  const parent = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'lnreader-kit-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const root = path.join(parent, 'press');
  const url = 'https://press.example/books/index.json';
  kit.initialize(root);
  kit.add(root, 'books', 'catalog');
  kit.add(root, 'stories', 'script');
  assert.throws(() => kit.build(root), /HTTPS/);
  kit.build(root, url);
  const read = file => fs.readFileSync(path.join(root, 'dist', file), 'utf8');
  const { plugins } = load('extension-policy').parseIndex(JSON.parse(read('index.json')), url);
  assert.equal(plugins[0].url, 'https://press.example/books/books.catalog.json');
  assert.equal(plugins[1].url, 'https://press.example/books/stories.js');
  const code = read('stories.js');
  const call = async (method, args) => {
    const result = await execute(code, method, args);
    assert.equal(result.type, 'result', result.error);
    return result.value;
  };
  await call('validate', []);
  const runtime = load('development-plugins', {
    './ExtensionExecutor': {}, './chapter-markup': load('chapter-markup', { htmlparser2: require('htmlparser2') }),
  });
  const source = runtime.scriptSource((path, title) => ({ title, plugin: { path } }), call);
  const [listing] = await source.search('');
  assert.equal(listing.title, 'My first book');
  assert.equal((await source.search('first'))[0].plugin.path, listing.plugin.path);
  assert.equal((await source.search('', 2)).length, 0);
  const book = await source.details(listing);
  assert.match(await source.chapter(book, book.chapters[0]), /your own writing/);

  fs.writeFileSync(path.join(root, 'sources/stories/index.ts'), 'export default { list() {} };');
  assert.throws(() => kit.build(root, url), /Plugin/);
  assert.equal(read('stories.js'), code);
});
