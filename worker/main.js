// Runs in a disposable Web Worker, with no React Native imports.
import { sharedPackages } from './packages';

let sequence = 0;
const requests = new Map();
const emit = self.postMessage.bind(self);
const serve = self.addEventListener.bind(self);
function request(path, options) {
  if (options && (options.method && options.method !== 'GET' || options.headers || options.body)) {
    return Promise.reject(new Error('Extensions support GET requests without custom headers.'));
  }
  if (requests.size >= 8) return Promise.reject(new Error('Too many active requests.'));
  const request = ++sequence;
  return new Promise((resolve, reject) => {
    requests.set(request, { resolve, reject });
    emit({ type: 'request', request, url: String(path) });
  });
}
async function fetchApi(path, options) {
  const response = await request(path, options);
  return new Response([204, 205, 304].includes(response.status) ? null : response.text, { status: response.status });
}
async function fetchText(...args) {
  const response = await fetchApi(...args);
  if (!response.ok) throw new Error('Source returned HTTP ' + response.status + '.');
  return response.text();
}
const requireExtensionModule = (name) => {
  if (name === '@libs/fetch') return { fetchText, fetchApi };
  if (name === '@libs/isAbsoluteUrl') return { isUrlAbsolute: (value) => /^https?:\/\//i.test(value) };
  if (Object.hasOwn(sharedPackages, name)) return sharedPackages[name];
  throw new Error('Unsupported extension module: ' + name);
};
serve('message', async ({ data }) => {
  if (data.type === 'response') {
    const pending = requests.get(data.request);
    requests.delete(data.request);
    if (pending) data.error ? pending.reject(new Error(data.error)) : pending.resolve(data.value);
    return;
  }
  try {
    const module = { exports: {} };
    new Function('require', 'module', 'exports', 'fetch', data.code)(requireExtensionModule, module, module.exports, fetchApi);
    const plugin = module.exports.default || module.exports;
    for (const method of ['popularNovels', 'searchNovels', 'parseNovel', 'parseChapter']) {
      if (typeof plugin[method] !== 'function') throw new Error('Missing extension method: ' + method);
    }
    if (data.method === 'popularNovels') data.args[1].filters = plugin.filters || {};
    const value = data.method === 'validate' ? true : await plugin[data.method](...data.args);
    emit({ type: 'result', value });
  } catch (error) {
    emit({ type: 'error', error: String(error && error.message || error) });
  }
});
