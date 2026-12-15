const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../test-support/ts-module');
const configure = require('../app.config');
const { expo: config } = require('../app.json');

test('store and community have separate app identifiers and release policies', (t) => {
  const key = 'EXPO_PUBLIC_LNREADER_EDITION';
  const previous = process.env[key];
  t.after(() => { if (previous == null) delete process.env[key]; else process.env[key] = previous; });
  const deps = {
    './reader-state': {}, './extension-http': {}, './extension-executor': {}, './extension-policy': {},
  };
  for (const edition of [undefined, 'store', 'community']) {
    if (edition) process.env[key] = edition;
    else delete process.env[key];
    const native = configure({ config });
    const { externalPlugins } = load('plugin-repositories', deps, { [key]: edition, EXPO_PUBLIC_DEV_PLUGINS: '1' });
    const community = edition === 'community';
    assert.equal(externalPlugins, community);
    if (community) {
      assert.equal(native.version, '0.2.0');
      assert.equal(native.android.versionCode, 3);
      assert.equal(native.ios.buildNumber, String(native.android.versionCode));
    }
    assert.equal(native.android.package, config.android.package + (community ? '.community' : ''));
    assert.equal(native.ios.bundleIdentifier, config.ios.bundleIdentifier + (community ? '.community' : ''));
  }
  process.env[key] = 'typo';
  assert.throws(() => configure({ config }), /Unknown/);
});
