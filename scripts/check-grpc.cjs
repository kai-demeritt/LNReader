// Offline interoperability fixture. Never run arbitrary source code in a Node VM.
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { runInNewContext } = require('node:vm');
const assert = require('node:assert/strict');
const { transformSync } = require('esbuild');
const load = require('../test-support/ts-module');
const source = readFileSync(process.argv[2]);
assert.equal(createHash('sha256').update(source).digest('hex'),
  '5d64a6bf70c8daf8696482d380cf8360abe7c1d76dc1c979c31a231830f28b5f', 'Unexpected plugin revision');
const code = transformSync(source, { loader: 'ts', format: 'cjs' }).code;
require('./build-worker.cjs');
const worker = require('../src/worker.generated.js');
const policy = load('extension-policy');
const site = 'https://www.wuxiaworld.com/';
const origins = ['https://api2.wuxiaworld.com'];
const chapter = '<p>Chapter one — 第一章</p>';

// Synthetic ChapterResponse → ChapterItem → StringValue. Each field fits a one-byte length.
function field(number, bytes) {
  assert(bytes.length < 128);
  return [number * 8 + 2, bytes.length, ...bytes];
}
const payload = field(1, field(5, field(1, Buffer.from(chapter))));
const frame = [0, 0, 0, 0, payload.length, ...payload, 128, 0, 0, 0, 0];

async function check() {
  const messages = [];
  let receive;
  const self = {
    addEventListener(event, callback) { receive = callback; },
    postMessage(message) { messages.push(message); },
  };
  runInNewContext(worker, { self, URL, URLSearchParams, FormData, Headers, Response, TextDecoder, TextEncoder, AbortController });
  const running = receive({ data: { type: 'run', code, method: 'parseChapter', args: ['novel/book/one'] } });
  const request = messages[0];
  assert.equal(request.type, 'request', request.error);
  assert.throws(() => policy.approvedUrl(request.url, site), /another host/);
  const url = policy.approvedUrl(request.url, site, origins);
  assert.equal(url, origins[0] + '/wuxiaworld.api.v2.Chapters/GetChapter');
  assert.throws(() => policy.requestOptions(request.options), /method/);
  const { body } = policy.requestOptions(request.options, true);
  assert.match(Buffer.from(body).toString(), /book.*one/s);
  const value = { status: 200, url, type: 'application/grpc-web', base64: Buffer.from(frame).toString('base64') };
  await receive({ data: { type: 'response', request: request.request, value } });
  await running;
  assert.equal(messages[1].type, 'result', messages[1].error);
  assert.equal(messages[1].value, chapter);
  console.log('Passed the offline gRPC-Web chapter fixture and permission checks.');
}
check().catch(error => { console.error(error.message); process.exitCode = 1; });
