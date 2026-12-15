import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'dist';
const edition = process.argv[3] ?? 'store';
assert(['store', 'community'].includes(edition), 'Unknown build edition');
for (const platform of ['android', 'ios']) {
  const dir = join(root, '_expo/static/js', platform);
  const files = readdirSync(dir);
  const maps = files.filter(name => name.endsWith('.map'));
  assert(maps.length, `Missing ${platform} source maps. Export with --source-maps.`);
  const sources = maps.flatMap(name => JSON.parse(readFileSync(join(dir, name), 'utf8')).sources);
  assert(sources.some(path => path.endsWith('/plugin-runtime.ts')), 'Expected the source adapter');
  assert(!sources.some(path => path.endsWith('/lnreader-samples.js')), 'Unexpected bundled demo');
  for (const file of ['development-plugins.ts', 'ExtensionExecutor.tsx', 'browser-page.ts', 'ExtensionBrowser.tsx', 'worker.generated.js']) {
    const bundled = sources.some(path => path.endsWith('/' + file));
    assert.equal(bundled, edition === 'community', `${platform} ${edition}: unexpected inclusion state for ${file}`);
  }
  console.log(`${platform} verified for ${edition}.`);
}
