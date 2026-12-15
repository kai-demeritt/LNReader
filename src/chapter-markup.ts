import { parseDocument } from 'htmlparser2';

const textTags = new Set('article b blockquote br code dd div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i li ol p pre q rp rt ruby section small span strong sub sup u ul'.split(' '));
const discardedTags = new Set(['head', 'script', 'style', 'iframe', 'object', 'template', 'svg', 'math']);

export function safeChapter(markup: unknown) {
  if (typeof markup !== 'string' || !markup.trim()) throw new Error('The extension returned an empty chapter.');
  const document = parseDocument(markup);
  function render(node: (typeof document.children)[number], depth: number): string {
    if (depth > 80) return '';
    if (node.type === 'text') {
      return node.data.replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]!);
    }
    if (node.type !== 'tag' || discardedTags.has(node.name)) return '';
    if (node.name === 'br' || node.name === 'hr') return '<' + node.name + '>';
    const children = node.children.map((child) => render(child, depth + 1)).join('');
    return textTags.has(node.name) ? '<' + node.name + '>' + children + '</' + node.name + '>' : children;
  }
  const body = document.children.map((node) => render(node, 0)).join('');
  if (!body.replace(/<[^>]+>/g, '').trim()) throw new Error('No readable text in chapter.');
  return body;
}
