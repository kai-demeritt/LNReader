const { AndroidConfig, withAndroidManifest, withDangerousMod, withFinalizedMod, withInfoPlist, withXcodeProject } = require('expo/config-plugins');
const plist = require('@expo/plist').default;
const fs = require('node:fs/promises');
const path = require('node:path');

const { httpHost } = require('../src/kavita-address');
const host = httpHost(process.env.EXPO_PUBLIC_KAVITA_HTTP_HOST);
function androidConfig(hosts) {
  return `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  ${hosts.length ? `<domain-config cleartextTrafficPermitted="true">
    ${hosts.map(name => `<domain includeSubdomains="false">${name}</domain>`).join('\n    ')}
  </domain-config>` : ''}
</network-security-config>
`;
}

module.exports = function withKavitaNetwork(config) {
  config = withInfoPlist(config, (config) => {
    config.modResults.NSAppTransportSecurity = { NSAllowsArbitraryLoads: false };
    config.modResults.NSLocalNetworkUsageDescription = 'LNReader connects to library servers you add, including servers on your local network.';
    return config;
  });
  // Keep the default plist safe for archives, including custom release configurations.
  config = withXcodeProject(config, config => {
    const name = config.modRequest.projectName;
    const configurations = config.modResults.pbxXCBuildConfigurationSection();
    for (const { name: variant, buildSettings } of Object.values(configurations)) {
      if (variant === 'Debug' && buildSettings?.INFOPLIST_FILE?.replaceAll('"', '') === name + '/Info.plist') {
        buildSettings.INFOPLIST_FILE = name + '/Info-Debug.plist';
      }
    }
    return config;
  });
  config = withFinalizedMod(config, ['ios', async config => {
    const directory = path.join(config.modRequest.platformProjectRoot, config.modRequest.projectName);
    const debug = plist.parse(await fs.readFile(path.join(directory, 'Info.plist'), 'utf8'));
    debug.NSAppTransportSecurity = {
      NSAllowsArbitraryLoads: false,
      NSAllowsLocalNetworking: true,
      ...(host && { NSExceptionDomains: { [host]: { NSExceptionAllowsInsecureHTTPLoads: true } } }),
    };
    await fs.writeFile(path.join(directory, 'Info-Debug.plist'), plist.build(debug));
    return config;
  }]);
  config = withAndroidManifest(config, (config) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults).$['android:networkSecurityConfig'] = '@xml/lnreader_network_security';
    return config;
  });
  return withDangerousMod(config, ['android', async (config) => {
    // Keep Metro's loopback exception and private server overrides out of releases.
    const debugHosts = [...new Set(['localhost', '127.0.0.1', '10.0.2.2', host].filter(Boolean))];
    for (const variant of ['main', 'debug']) {
      const resources = path.join(config.modRequest.platformProjectRoot, 'app/src', variant, 'res/xml');
      await fs.mkdir(resources, { recursive: true });
      await fs.writeFile(path.join(resources, 'lnreader_network_security.xml'),
        androidConfig(variant === 'debug' ? debugHosts : []));
    }
    return config;
  }]);
};
