const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const ts = require('typescript');

module.exports = function load(name, dependencies = {}, env = {}) {
  const api = {};
  const { outputText } = ts.transpileModule(readFileSync('src/' + name + '.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, {
    __DEV__: false, process: { env }, exports: api, URL, FormData, TextDecoder, AbortController, setTimeout, clearTimeout,
    require(id) {
      if (id === './browse-filters') return load('browse-filters');
      if (id === 'react-native-url-polyfill') return { URL };
      if (!Object.hasOwn(dependencies, id)) throw new Error('Unexpected dependency ' + id);
      return dependencies[id];
    },
  });
  return api;
};
