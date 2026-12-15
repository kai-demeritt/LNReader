const test = require('node:test');
const assert = require('node:assert/strict');
const { runInNewContext } = require('node:vm');
const load = require('../test-support/ts-module');
require('../scripts/build-worker.cjs');
const worker = require('../src/worker.generated.js');

async function execute(code, method) {
  const messages = [];
  let receive;
  const self = {
    postMessage(message) { messages.push(message); },
    addEventListener(event, callback) { receive = callback; },
  };
  runInNewContext(worker, { self, URL, TextDecoder, TextEncoder, Response, AbortController });
  await receive({ data: { type: 'run', code, method, args: [] } });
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
