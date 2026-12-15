import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'dist';
for (const platform of ['android', 'ios']) {
  const dir = join(root, '_expo/static/js', platform);
  const files = readdirSync(dir);
  const maps = files.filter(name => name.endsWith('.map'));
  assert(maps.length, `Missing ${platform} source maps. Export with --source-maps.`);
  const sources = maps.flatMap(name => JSON.parse(readFileSync(join(dir, name), 'utf8')).sources);
  assert(sources.some(path => path.endsWith('/plugin-runtime.ts')), 'Expected the source adapter');
  assert(sources.some(path => path.endsWith('/lnreader-samples.js')), 'Missing offline demo');
  assert(!sources.some(path => path.includes('development-plugins')), 'Development plugin executor in release');
  console.log(`${platform} includes the offline demo and excludes the external plugin executor.`);
}
