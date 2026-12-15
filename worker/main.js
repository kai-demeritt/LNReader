// Runs in a disposable Web Worker, with no React Native imports.
import { sharedPackages } from './packages';
import { toByteArray } from 'base64-js';

let sequence = 0;
const requests = new Map();
const emit = self.postMessage.bind(self);
const serve = self.addEventListener.bind(self);
function request(path, options, browser = false) {
  const method = String(options?.method ?? 'GET').toUpperCase();
  const headers = Object.fromEntries(new Headers(options?.headers));
  let body = options?.body;
  let form;
  let frame;
  if (ArrayBuffer.isView(body) || body instanceof ArrayBuffer) {
    if (body.byteLength > 32768) throw new Error('Extension frame too large.');
    const bytes = ArrayBuffer.isView(body)
      ? new Uint8Array(body.buffer, body.byteOffset, body.byteLength)
      : new Uint8Array(body);
    frame = Array.from(bytes);
    body = undefined;
  } else if (body instanceof URLSearchParams) {
    headers['content-type'] ??= 'application/x-www-form-urlencoded;charset=UTF-8';
    body = body.toString();
  } else if (body instanceof FormData) {
    form = [...body.entries()];
    if (form.some(([, value]) => typeof value !== 'string')) throw new Error('File uploads are not supported.');
    delete headers['content-type']; // The host supplies the multipart boundary.
    body = undefined;
  }
  if (body != null && typeof body !== 'string') throw new Error('Expected a text request body.');
  if (requests.size >= 8) return Promise.reject(new Error('Too many active requests.'));
  const request = ++sequence;
  return new Promise((resolve, reject) => {
    requests.set(request, { resolve, reject });
    const target = { request, url: String(path) };
    if (browser) emit({ type: 'browser', ...target });
    else emit({ type: 'request', ...target, options: { method, headers, body: body ?? undefined, form, frame } });
  });
}
// The user controls page readiness. Never pass plugin-supplied code, selectors or
// timing options into the browser.
async function fetchViaWebview(url) {
  return request(url, undefined, true);
}
async function fetchApi(path, options) {
  const response = await request(path, options);
  const body = response.base64 === undefined ? response.text : toByteArray(response.base64);
  const result = new Response([204, 205, 304].includes(response.status) ? null : body, {
    status: response.status, headers: response.type ? { 'Content-Type': response.type } : {},
  });
  Object.defineProperty(result, 'url', { value: response.url });
  return result;
}
async function fetchText(...args) {
  const response = await fetchApi(...args);
  if (!response.ok) throw new Error('Source returned HTTP ' + response.status + '.');
  return response.text();
}
// Each invocation receives only the current installation's small JSON namespace.
const values = new Map();
let changed = false;
const storage = {
  get: key => values.get(String(key)),
  set(key, value) { changed = true; values.set(String(key), value); },
  delete(key) { changed = true; values.delete(String(key)); },
  clearAll() { changed = true; values.clear(); },
  getAllKeys: () => [...values.keys()],
};
const requireExtensionModule = (name) => {
  if (name === '@libs/storage') return { storage, localStorage: storage };
  if (name === '@libs/fetch') return { fetchText, fetchApi, fetchViaWebview };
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
    if (data.storage) {
      for (const [key, value] of Object.entries(JSON.parse(data.storage))) values.set(key, value);
    }
    const module = { exports: {} };
    new Function('require', 'module', 'exports', 'fetch', data.code)(requireExtensionModule, module, module.exports, fetchApi);
    const plugin = module.exports.default || module.exports;
    for (const method of ['popularNovels', 'searchNovels', 'parseNovel', 'parseChapter']) {
      if (typeof plugin[method] !== 'function') throw new Error('Missing extension method: ' + method);
    }
    if (data.method === 'popularNovels') {
      const overrides = data.args[1].filters ?? {};
      data.args[1].filters = Object.fromEntries(Object.entries(plugin.filters ?? {})
        .map(([key, { type, value }]) => [key, { type, value: Object.hasOwn(overrides, key) ? overrides[key] : value }]));
    }
    if (data.method === 'parsePage' && typeof plugin.parsePage !== 'function') {
      throw new Error('Missing extension method: parsePage');
    }
    const value = data.method === 'validate'
      ? {
        filters: Object.entries(plugin.filters ?? {}).slice(0, 24).map(([key, filter]) => ({
          key, type: filter?.type, label: filter?.label, value: filter?.value,
          options: Array.isArray(filter?.options) && filter.options.length <= 128
            ? filter.options.map(option => ({ label: option?.label, value: option?.value })) : undefined,
        })),
        switches: Object.entries(plugin.pluginSettings ?? {})
          .filter(([, setting]) => setting?.type === 'Switch')
          .slice(0, 12)
          .map(([key, setting]) => ({ key, label: setting.label, initial: setting.value === true })),
      }
      : await plugin[data.method](...data.args);
    const saved = changed ? JSON.stringify(Object.fromEntries(values)) : undefined;
    if (saved && saved.length > 32768) throw new Error('Extension storage limit reached.');
    emit({ type: 'result', value, storage: saved });
  } catch (error) {
    emit({ type: 'error', error: String(error && error.message || error) });
  }
});
