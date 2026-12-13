import { DOMParser, type Element, type Node as XmlNode } from '@xmldom/xmldom';
import { fromByteArray } from 'base64-js';
import { strFromU8, unzipSync } from 'fflate';

export const maxEpubBytes = 64 * 1024 * 1024;
const maxMarkupBytes = 2 * 1024 * 1024;
const readableTags = new Set(
  'article aside b bdi bdo blockquote br caption cite code dd del div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i ins li mark ol p pre q rp rt ruby s section small span strong sub sup table tbody td th thead tr u ul'.split(' '),
);
const discardedTags = new Set(['script', 'style', 'iframe', 'object', 'template']);
const imageTypes: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
};

function imageUri(files: Record<string, Uint8Array>, path: string, limit = Infinity) {
  const extension = path.split('.').pop()?.toLowerCase() ?? '';
  const type = Object.hasOwn(imageTypes, extension) ? imageTypes[extension] : undefined;
  const bytes = Object.hasOwn(files, path) ? files[path] : undefined;
  if (type && bytes && bytes.length <= limit) return `data:${type};base64,${fromByteArray(bytes)}`;
}

function escape(text: string) {
  return text.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

function resolvePath(parent: string, reference: string) {
  const path = reference.split(/[?#]/, 1)[0];
  if (!path || /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(path)) return '';

  const parts = parent.split('/').slice(0, -1);
  for (const encoded of path.split('/')) {
    let part: string;
    try {
      part = decodeURIComponent(encoded);
    } catch {
      return '';
    }
    if (part === '..') {
      if (!parts.length) return '';
      parts.pop();
    } else if (part && part !== '.') {
      parts.push(part);
    }
  }
  return parts.join('/');
}

function markup(files: Record<string, Uint8Array>, path: string) {
  const bytes = Object.hasOwn(files, path) ? files[path] : undefined;
  if (!bytes || bytes.length > maxMarkupBytes) throw new Error('The EPUB contains missing or oversized markup.');
  return new DOMParser({
    onError(level, message) {
      if (level !== 'warning') throw new Error(message);
    },
  }).parseFromString(strFromU8(bytes), 'application/xml');
}

export function openEpub(bytes: Uint8Array) {
  if (bytes.length > maxEpubBytes) throw new Error('This EPUB is too large to open.');
  let expandedBytes = 0;
  const files = unzipSync(bytes, { filter(entry) {
    expandedBytes += entry.originalSize;
    if (expandedBytes > maxEpubBytes) throw new Error('This EPUB expands beyond the reader’s size limit.');
    return true;
  }});
  if (!Object.hasOwn(files, 'mimetype') || strFromU8(files.mimetype).trim() !== 'application/epub+zip') {
    throw new Error('This file is not an EPUB.');
  }

  const container = markup(files, 'META-INF/container.xml');
  const packagePath = container.getElementsByTagNameNS('*', 'rootfile').item(0)?.getAttribute('full-path');
  if (!packagePath) throw new Error('The EPUB has no package document.');
  const publication = markup(files, packagePath);
  const metadata = publication.getElementsByTagNameNS('*', 'metadata').item(0);
  const dc = 'http://purl.org/dc/elements/1.1/';
  const title = metadata?.getElementsByTagNameNS(dc, 'title').item(0)?.textContent?.trim();
  const author = Array.from(metadata?.getElementsByTagNameNS(dc, 'creator') ?? [])
    .map((creator) => creator.textContent?.trim()).filter(Boolean).join(', ') || undefined;
  const summary = metadata?.getElementsByTagNameNS(dc, 'description').item(0)?.textContent
    ?.replace(/<\/?[a-z][^>]*>/gi, ' ').replace(/\s+/g, ' ').trim() || undefined;
  const spine = publication.getElementsByTagNameNS('*', 'spine').item(0);
  const items = Array.from(publication.getElementsByTagNameNS('*', 'item'));
  const manifest = new Map(items.map((item) => [
    item.getAttribute('id'), resolvePath(packagePath, item.getAttribute('href') ?? ''),
  ]));
  const legacyCover = Array.from(metadata?.getElementsByTagNameNS('*', 'meta') ?? [])
    .find((meta) => meta.getAttribute('name')?.toLowerCase() === 'cover')?.getAttribute('content');
  const coverId = items.find((item) => item.getAttribute('properties')?.split(/\s+/).includes('cover-image'))
    ?.getAttribute('id') || legacyCover;
  const coverPath = coverId ? manifest.get(coverId) : undefined;
  const chapters = Array.from(spine?.getElementsByTagNameNS('*', 'itemref') ?? [])
    .filter((item) => item.getAttribute('linear') !== 'no')
    .map((item) => manifest.get(item.getAttribute('idref')))
    .filter((path): path is string => !!path);
  if (!chapters.length) throw new Error('The EPUB has no readable chapters.');

  return {
    title,
    author,
    summary,
    cover: coverPath ? imageUri(files, coverPath, 2 * 1024 * 1024) : undefined,
    count: chapters.length,
    chapterBody(index: number) {
      const path = chapters[index];
      const document = markup(files, path);
      const body = document.getElementsByTagNameNS('*', 'body').item(0);
      if (!body) throw new Error('This section has no reader content.');

      function renderImage(reference: string, description: string) {
        const image = imageUri(files, resolvePath(path, reference));
        const alt = escape(description);
        return image ? `<img alt="${alt}" src="${image}">` : alt;
      }

      function render(node: XmlNode): string {
        if (node.nodeType === 3 || node.nodeType === 4) return escape(node.nodeValue ?? '');
        if (node.nodeType !== 1) return '';
        const element = node as Element;
        const tag = (element.localName ?? element.tagName).toLowerCase();
        if (discardedTags.has(tag)) return '';
        if (tag === 'img') {
          return renderImage(element.getAttribute('src') ?? '', element.getAttribute('alt') ?? '');
        }
        if (tag === 'svg') {
          // Many EPUB covers wrap a raster image in SVG. Render only that local image.
          const image = element.getElementsByTagNameNS('http://www.w3.org/2000/svg', 'image').item(0);
          const reference = image?.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || image?.getAttribute('href');
          return reference ? renderImage(reference, element.getAttribute('aria-label') || 'Illustration') : '';
        }
        if (tag === 'br' || tag === 'hr') return `<${tag}>`;
        const children = Array.from(node.childNodes, render).join('');
        return readableTags.has(tag) ? `<${tag}>${children}</${tag}>` : children;
      }

      return Array.from(body.childNodes, render).join('');
    },
  };
}
