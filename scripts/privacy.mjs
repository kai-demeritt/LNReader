import { readFileSync, writeFileSync } from 'node:fs';
import policy from '../src/privacy.json' with { type: 'json' };

const markdown = '# LNReader privacy policy\n\n' + Object.entries(policy)
  .map(([heading, body]) => `## ${heading}\n\n${body}\n`).join('\n');
if (process.argv.includes('--check')) {
  if (markdown !== readFileSync('PRIVACY.md', 'utf8')) throw new Error('Run node scripts/privacy.mjs');
} else {
  writeFileSync('PRIVACY.md', markdown);
}
