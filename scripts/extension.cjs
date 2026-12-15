const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { buildSync } = require('esbuild');
// Load only LNReader's own parser. Author code is type-checked and bundled without running it.
const { parseIndex, parseCatalog, https, installationOrigins } = require('../test-support/ts-module')('extension-policy');
const kit = path.join(__dirname, '../extension-kit');
const usage = `npm run extension -- init <directory>
npm run extension -- add <directory> <source-id> catalog|script
npm run extension -- build <directory> [https://publisher.example/index.json]`;

function json(data) {
  return JSON.stringify(data, null, 2) + '\n';
}

function read(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { throw new Error(file + ' — ' + error.message); }
}

function validId(id) {
  if (!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(id)) throw new Error('Use a lowercase ID with letters, digits, underscores or hyphens.');
  return id;
}

function initialize(root) {
  const id = validId(path.basename(root));
  fs.mkdirSync(root);
  fs.mkdirSync(path.join(root, 'sources'));
  fs.writeFileSync(path.join(root, 'repository.json'), json({ id, name: id }));
  fs.copyFileSync(path.join(kit, 'sdk.ts'), path.join(root, 'sdk.ts'));
  fs.writeFileSync(path.join(root, 'tsconfig.json'), json({ compilerOptions: {
    target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', strict: true,
    noEmit: true, lib: ['ES2022', 'WebWorker'], types: [],
  }, include: ['sdk.ts', 'sources/**/*.ts'] }));
  fs.writeFileSync(path.join(root, '.gitignore'), '/dist/\n');
}

function add(root, id, kind) {
  const directory = path.join(root, 'sources', validId(id));
  fs.mkdirSync(directory);
  const entry = { name: id, version: '1.0.0', lang: 'English', rating: 'general', kind };
  if (kind === 'catalog') {
    fs.writeFileSync(path.join(directory, 'catalog.json'), json({ version: 1, books: [
      { id: 'first-book', title: 'My first book', author: 'Your name', chapters: [
        { id: 'one', title: 'The beginning', text: 'Replace this paragraph with your own writing.' },
      ] },
    ] }));
  } else {
    entry.site = 'https://example.org/';
    fs.copyFileSync(path.join(kit, 'starter.ts.txt'), path.join(directory, 'index.ts'));
  }
  fs.writeFileSync(path.join(directory, 'manifest.json'), json(entry));
}

function checkScripts(root, ids) {
  if (!ids.length) return;
  // Check every default export, including sources that omit defineSource.
  const contract = path.join(root, '__check__.ts');
  const source = ["import type { Plugin } from './sdk';", ...ids.map((id, i) =>
    `import plugin${i} from './sources/${id}/index';\nconst checked${i}: Plugin = plugin${i};`)].join('\n');
  const options = {
    strict: true, noEmit: true, types: [], lib: ['lib.es2022.d.ts', 'lib.webworker.d.ts'],
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
  };
  const host = ts.createCompilerHost(options);
  const get = host.getSourceFile.bind(host);
  host.getSourceFile = (file, language, ...rest) => file === contract
    ? ts.createSourceFile(file, source, language) : get(file, language, ...rest);
  const program = ts.createProgram([contract], options, host);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length) throw new Error(ts.formatDiagnostics(diagnostics, host));
}

function build(root, address) {
  const { id, name } = read(path.join(root, 'repository.json'));
  const base = address && https(address);
  if (base && !base.endsWith('/index.json')) throw new Error('Supply the full HTTPS URL ending in /index.json.');
  const sources = [];
  const files = new Map();
  const scripts = [];
  const folder = path.join(root, 'sources');
  for (const item of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!item.isDirectory()) continue;
    const key = validId(item.name);
    const dir = path.join(folder, key);
    const { name, lang, version, rating, kind, site, permissions } = read(path.join(dir, 'manifest.json'));
    const entry = { id: key, name, lang, version, rating };
    if (!['general', 'mature', 'unrated'].includes(rating)) throw new Error('Invalid rating for ' + key);
    if (kind === 'catalog') {
      const catalog = read(path.join(dir, 'catalog.json'));
      if (base) {
        const file = key + '.catalog.json';
        parseCatalog(catalog, new URL(file, base).href);
        files.set(file, json(catalog));
        entry.lnreaderCatalog = './' + file;
      } else entry.catalog = catalog;
    } else if (kind === 'script') {
      if (!base) throw new Error('Script sources require the HTTPS index.json URL.');
      if (permissions !== undefined && (
        !permissions || typeof permissions !== 'object' || Array.isArray(permissions) ||
        Object.keys(permissions).some(key => !['origins', 'post'].includes(key)) ||
        ('post' in permissions && typeof permissions.post !== 'boolean') ||
        ('origins' in permissions && !Array.isArray(permissions.origins))
      )) throw new Error('Expected only origins and a boolean post flag in permissions for ' + key);
      scripts.push(key);
      Object.assign(entry, { site, permissions, url: './' + key + '.js' });
    } else throw new Error('Unknown extension kind for ' + key);
    sources.push(entry);
  }
  const index = { id, name, sources };
  const parsed = parseIndex(index, base);
  for (const entry of parsed.plugins) installationOrigins(entry, []);
  checkScripts(root, scripts);
  for (const key of scripts) {
    const result = buildSync({
      entryPoints: [path.join(folder, key, 'index.ts')], bundle: true, write: false, format: 'cjs',
      target: 'es2022', platform: 'browser', minify: true, external: ['@libs/storage'], logLevel: 'silent',
    });
    files.set(key + '.js', result.outputFiles[0].text);
  }
  files.set('index.json', json(index));
  for (const [file, data] of files) {
    if (Buffer.byteLength(data) > 2 * 1024 * 1024) throw new Error(file + ' exceeds the 2 MiB limit.');
  }
  const out = path.join(root, 'dist');
  fs.mkdirSync(out, { recursive: true });
  for (const [file, data] of files) fs.writeFileSync(path.join(out, file), data);
  return [...files.keys()];
}

function main([action, directory, arg, kind, ...extra]) {
  if (!directory || extra.length) throw new Error(usage);
  const root = path.resolve(directory);
  if (action === 'init' && !arg) initialize(root);
  else if (action === 'add' && arg && ['catalog', 'script'].includes(kind)) add(root, arg, kind);
  else if (action === 'build' && !kind) {
    const files = build(root, arg);
    console.log(files.map(file => path.join(root, 'dist', file)).join('\n'));
  } else throw new Error(usage);
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { initialize, add, build };
