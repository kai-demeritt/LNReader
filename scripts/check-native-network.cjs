// Run after prebuilding in a disposable checkout with a synthetic development host.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const plist = require('@expo/plist').default;
const xcode = require('xcode');

const host = 'dev.example.test';
const name = process.env.EXPO_PUBLIC_LNREADER_EDITION === 'community' ? 'LNReaderCommunity' : 'LNReader';
const project = xcode.project(`ios/${name}.xcodeproj/project.pbxproj`).parseSync();
const settings = Object.values(project.pbxXCBuildConfigurationSection());
for (const variant of ['Debug', 'Release']) {
  const configs = settings.filter(item => item.name === variant && item.buildSettings?.INFOPLIST_FILE);
  assert.equal(configs.length, 1, `Expected one ${variant} app plist`);
  const file = configs[0].buildSettings.INFOPLIST_FILE.replaceAll('"', '');
  const xml = readFileSync('ios/' + file, 'utf8');
  const transport = plist.parse(xml).NSAppTransportSecurity;
  const source = variant === 'Debug' ? 'debug' : 'main';
  const network = readFileSync(`android/app/src/${source}/res/xml/lnreader_network_security.xml`, 'utf8');
  assert.ok(network.includes('<base-config cleartextTrafficPermitted="false" />'));
  if (variant === 'Debug') {
    assert.equal(transport.NSAllowsLocalNetworking, true);
    assert.equal(transport.NSExceptionDomains[host].NSExceptionAllowsInsecureHTTPLoads, true);
    assert.ok(network.includes(`>${host}</domain>`));
  } else {
    assert.deepEqual({ ...transport }, { NSAllowsArbitraryLoads: false });
    assert.ok(!xml.includes(host));
    assert.ok(!network.includes(host));
    assert.doesNotMatch(network, /cleartextTrafficPermitted\s*=\s*["']true/);
  }
}
console.log(`${name} HTTP exceptions are confined to Debug.`);
