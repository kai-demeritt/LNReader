import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { fromByteArray } from 'base64-js';

import { registerExtensionExecutor, type ExtensionCall } from './extension-executor';
import { ExtensionBrowser } from './ExtensionBrowser';
import { approvedUrl } from './extension-policy';
import { extensionRequest } from './extension-http';
import { readExtensionStorage, writeExtensionStorage } from './reader-state';

const worker: string = require('./worker.generated.js');
const baseUrl = 'https://extension-host.invalid/';
const source = { baseUrl, html: `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-lnr' 'unsafe-eval'; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<script nonce="lnr">
let worker;
let active;
const script = new Blob([${JSON.stringify(worker).replace(/</g, '\\u003c')}], { type: 'application/javascript' });
const send = (message) => window.ReactNativeWebView.postMessage(JSON.stringify(message));
window.extensionHost = {
  start(id, call) {
    if (worker) worker.terminate();
    const url = URL.createObjectURL(script);
    const current = worker = new Worker(url);
    URL.revokeObjectURL(url);
    active = id;
    current.onmessage = ({ data }) => {
      if (current !== worker) return;
      try {
        const json = JSON.stringify({ ...data, id });
        if (json.length > 2097152) throw Error();
        window.ReactNativeWebView.postMessage(json);
      } catch {
        send({ id, type: 'error', error: 'Invalid or oversized extension response.' });
      }
    };
    current.onerror = () => { if (current === worker) send({ id, type: 'error', error: 'Could not start extension.' }); };
    current.postMessage({ type: 'run', ...call });
  },
  respond(id, message) {
    if (id === active && worker) worker.postMessage({ ...message, type: 'response' });
  },
  stop(id) {
    if (id !== active || !worker) return;
    worker.terminate();
    worker = undefined;
  }
};
</script>` };

type Job = {
  id: number;
  call: ExtensionCall;
  controller: AbortController;
  start: boolean;
  requests: number;
  browserUsed?: boolean;
  deadline: (ms: number) => void;
  finish: (error?: Error, value?: unknown) => void;
};

export function ExtensionExecutor() {
  const [browser, setBrowser] = useState<{
    job: Job; url: string; publisher: string; name: string; finish: (html?: string) => void;
  }>();
  const [mounted, setMounted] = useState(false);
  const view = useRef<WebView<unknown>>(null);
  const ready = useRef(false);
  const queue = useRef<Job[]>([]);
  const sequence = useRef(0);

  function inject(method: string, id: number, value?: unknown) {
    view.current?.injectJavaScript(`window.extensionHost.${method}(${id}, ${JSON.stringify(value ?? null)}); true;`);
  }

  function advance() {
    const job = queue.current[0];
    if (!ready.current || !job || job.start) return;
    job.start = true;
    const storage = job.call.id ? readExtensionStorage(job.call.id) : undefined;
    const { code, method, args } = job.call;
    inject('start', job.id, { code, method, args, storage });
  }

  useEffect(() => {
    const unregister = registerExtensionExecutor((call, signal) => new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('Extension request cancelled.'));
        return;
      }

      if (queue.current.length >= 16) return reject(new Error('Too many extension tasks.'));
      setMounted(true);
      const abort = () => job.finish(new Error('Extension request cancelled.'));
      let timeout: ReturnType<typeof setTimeout>;
      const job: Job = {
        deadline(ms) {
          clearTimeout(timeout);
          timeout = setTimeout(() => job.finish(new Error('The extension timed out.')), ms);
        },
        id: ++sequence.current, call, controller: new AbortController(), start: false, requests: 0,
        finish(error, value) {
          if (!queue.current.includes(job)) return;
          queue.current = queue.current.filter((entry) => entry !== job);
          job.controller.abort();
          if (job.browserUsed) setBrowser(current => current?.job === job ? undefined : current);
          clearTimeout(timeout);
          signal?.removeEventListener('abort', abort);
          if (job.start) inject('stop', job.id);
          if (error) reject(error);
          else resolve(value);
          advance();
        },
      };
      job.deadline(20_000);
      signal?.addEventListener('abort', abort, { once: true });
      queue.current.push(job);
      advance();
    }));
    return () => {
      unregister();
      ready.current = false;
      for (const job of queue.current) job.finish(new Error('The extension reader closed.'));
    };
  }, []);

  async function message({ nativeEvent: { data } }: WebViewMessageEvent) {
    const job = queue.current[0];
    if (!job || data.length > 2 * 1024 * 1024) return;
    const payload: unknown = JSON.parse(data);
    if (!payload || typeof payload !== 'object' || !('id' in payload) || payload.id !== job.id || !('type' in payload)) return;
    if (payload.type === 'result' && 'value' in payload) {
      if (job.call.id && 'storage' in payload && typeof payload.storage === 'string') {
        try {
          writeExtensionStorage(job.call.id, payload.storage);
        } catch {
          return job.finish(new Error('Could not save extension settings.'));
        }
      }
      return job.finish(undefined, payload.value);
    }
    if (payload.type === 'error' && 'error' in payload) job.finish(new Error(String(payload.error)));
    if ((payload.type !== 'request' && payload.type !== 'browser') || !('request' in payload) || !('url' in payload) ||
        typeof payload.request !== 'number' || typeof payload.url !== 'string') return;

    if (job.call.method === 'validate' || ++job.requests > 12 || payload.url.length > 2048) {
      job.finish(new Error('Request not permitted for this task.'));
      return;
    }
    const request = payload.request;
    try {
      if (payload.type === 'browser') {
        const access = job.call.browserAccess;
        if (!access || job.browserUsed || !job.call.id) throw new Error('Page review unavailable for this task.');
        const url = approvedUrl(payload.url, job.call.site, job.call.origins);
        const identity = access();
        job.browserUsed = true;
        job.deadline(120_000);
        let finished = false;
        setBrowser({ job, url, ...identity, finish(html) {
          if (finished || job.controller.signal.aborted || queue.current[0] !== job) return;
          finished = true;
          setBrowser(undefined);
          job.deadline(20_000);
          try {
            access();
            inject('respond', job.id, { request, value: { ok: !!html, html: html ?? '' } });
          } catch {
            job.finish(new Error('Source access changed during page review.'));
          }
        } });
        return;
      }
      const result = await extensionRequest(payload.url, job.call.site, job.controller.signal, undefined, {
        origins: job.call.origins, allowPost: job.call.allowPost,
        options: 'options' in payload ? payload.options : undefined,
      });
      const body = result.binary ? { base64: fromByteArray(result.bytes) } : { text: new TextDecoder().decode(result.bytes) };
      const value = { url: result.url, type: result.type, status: result.status, ...body };
      inject('respond', job.id, { request, value });
    } catch (error) {
      inject('respond', job.id, { request, error: error instanceof Error ? error.message : 'Source request failed.' });
    }
  }

  function fail() {
    ready.current = false;
    for (const job of queue.current) job.finish(new Error('The extension reader stopped.'));
    view.current?.reload();
  }

  if (!mounted) return null;
  return <>
    {browser && <ExtensionBrowser key={browser.job.id} url={browser.url} name={browser.name}
      publisher={browser.publisher} finish={browser.finish} />}
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.hidden}>
      <WebView ref={view} source={source} cacheEnabled={false} domStorageEnabled={false}
        javaScriptCanOpenWindowsAutomatically={false} allowFileAccess={false} allowUniversalAccessFromFileURLs={false}
        sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} originWhitelist={['*']}
        onShouldStartLoadWithRequest={({ url }) => url === baseUrl || url === 'about:blank'}
        onLoad={() => { ready.current = true; advance(); }}
        onMessage={(event) => { void message(event).catch(fail); }}
        onContentProcessDidTerminate={fail} onRenderProcessGone={fail}
      />
    </View>
  </>;
}

const styles = StyleSheet.create({ hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 } });
