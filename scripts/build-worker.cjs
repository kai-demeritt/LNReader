const { buildSync } = require('esbuild');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');

const { outputFiles } = buildSync({
  absWorkingDir: join(__dirname, '..'), entryPoints: ['worker/main.js'], bundle: true,
  write: false, platform: 'browser', format: 'iife', target: 'es2022', minify: true,
});
writeFileSync(join(__dirname, '../src/worker.generated.js'), 'module.exports = ' + JSON.stringify(outputFiles[0].text) + ';\n');
