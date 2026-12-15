import { parseDocument } from 'htmlparser2';
import { URL } from 'react-native-url-polyfill';

import { approvedUrl, https } from './extension-policy';

export const maxPageSize = 512 * 1024;

export function matchesPage(input: string, expected: string) {
  try {
    return https(input) === expected;
  } catch {
    return false;
  }
}

const omit = new Set(('head script style noscript iframe frame object embed svg math template canvas form input textarea ' +
  'select button option datalist audio video source link meta').split(' '));
const keep = new Set(('main article section div p span a ul ol li h1 h2 h3 h4 h5 h6 strong em i b small blockquote ' +
  'header footer nav aside br hr pre code table thead tbody tr td th figure figcaption time img ruby rt rp').split(' '));

function escape(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// The page controls its own DOM and can forge WebView messages. Rebuild the copy
// outside that WebView. Never render this HTML in the native review screen.
export function browserCopy(markup: string, expected: string) {
  if (markup.length > maxPageSize) throw new Error('This page is too large to share.');
  const document = parseDocument(markup);
  const words: string[] = [];
  let count = 0;
  function render(node: typeof document.children[number], depth: number): string {
    if (++count > 30000 || depth > 80) throw new Error('This page is too complex to share.');
    if (node.type === 'text') {
      if (node.data.trim()) words.push(node.data.trim());
      return escape(node.data);
    }
    if (node.type !== 'tag' || omit.has(node.name)) return '';
    const attrs = node.attribs;
    if ('hidden' in attrs || 'contenteditable' in attrs || attrs['aria-hidden'] === 'true' ||
        /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(attrs.style ?? '')) return '';
    const children = node.children.map(child => render(child, depth + 1)).join('');
    if (!keep.has(node.name)) return children;
    let tag = '<' + node.name;
    for (const key of ['class', 'id']) {
      const value = attrs[key];
      if (value && /^[\w .:-]{1,200}$/.test(value)) tag += ' ' + key + '="' + escape(value) + '"';
    }
    const link = node.name === 'a' ? 'href' : node.name === 'img' ? 'src' : undefined;
    if (link && attrs[link]) {
      try {
        const url = new URL(approvedUrl(attrs[link], expected));
        tag += ' ' + link + '="' + escape(url.origin + url.pathname) + '"';
      } catch { /* Drop external URLs and non-HTTPS schemes. */ }
    }
    if (node.name === 'img' || node.name === 'br' || node.name === 'hr') return tag + '>';
    return tag + '>' + children + '</' + node.name + '>';
  }
  const html = '<body>' + document.children.map(node => render(node, 0)).join('') + '</body>';
  if (html.length > maxPageSize) throw new Error('This page is too large to share.');
  if (!words.length) throw new Error('No readable text found. Wait for the page to finish loading.');
  return { html, text: words.join(' ') };
}
