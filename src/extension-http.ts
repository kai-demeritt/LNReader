import { fetch } from 'expo/fetch';
import { approvedUrl, requestOptions } from './extension-policy';

// Repository metadata, chapters and worker calls use the same bounded, credential-free transport.
export async function extensionRequest(input: string, base: string, signal?: AbortSignal, max = 2 * 1024 * 1024,
  grant?: { origins?: string[]; allowPost?: boolean; options?: unknown }) {
  const url = approvedUrl(input, base, grant?.origins);
  const options = requestOptions(grant?.options, grant?.allowPost);
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, 20000);
  try {
    const response = await fetch(url, {
      credentials: 'omit', redirect: 'error', signal: controller.signal, method: options.method,
      headers: { ...options.headers, 'Cache-Control': 'no-store' }, body: options.body,
    }).catch(error => {
      if (signal?.aborted) throw error;
      throw new Error(controller.signal.aborted ? 'The source timed out.' : 'Could not connect to this source.');
    });
    if (response.redirected || (response.url && response.url !== url)) throw new Error('Source redirects are disabled.');
    if (Number(response.headers.get('content-length')) > max) throw new Error('Source response is too large.');
    const reader = response.body?.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    while (reader) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw new Error('Source response is too large.');
      parts.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
      bytes.set(part, offset);
      offset += part.byteLength;
    }
    const binary = options.headers['content-type'] === 'application/grpc-web+proto';
    return { url, status: response.status, bytes, binary, type: response.headers.get('content-type')?.split(';')[0] };
  } finally {
    controller.abort();
    signal?.removeEventListener('abort', abort);
    clearTimeout(timer);
  }
}

export async function sourceText(url: string, base: string, signal?: AbortSignal) {
  const { status, bytes } = await extensionRequest(url, base, signal);
  if (status !== 200) throw new Error(`Source returned HTTP ${status}.`);
  return new TextDecoder().decode(bytes);
}
