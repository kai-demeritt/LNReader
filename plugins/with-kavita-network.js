const { AndroidConfig, withAndroidManifest, withDangerousMod, withInfoPlist } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

const { httpHost } = require('../src/kavita-address');
const host = httpHost(process.env.EXPO_PUBLIC_KAVITA_HTTP_HOST);
const androidConfig = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  ${host ? `<domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">${host}</domain>
  </domain-config>` : ''}
</network-security-config>
`;

module.exports = function withKavitaNetwork(config) {
  config = withInfoPlist(config, (config) => {
    if (host) {
      const transport = config.modResults.NSAppTransportSecurity ??= {};
      const domains = transport.NSExceptionDomains ??= {};
      domains[host] = { NSExceptionAllowsInsecureHTTPLoads: true };
    }
    config.modResults.NSLocalNetworkUsageDescription = 'LNReader connects to library servers you add, including servers on your local network.';
    return config;
  });
  config = withAndroidManifest(config, (config) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults).$['android:networkSecurityConfig'] = '@xml/lnreader_network_security';
    return config;
  });
  return withDangerousMod(config, ['android', async (config) => {
    const resources = path.join(config.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    await fs.mkdir(resources, { recursive: true });
    await fs.writeFile(path.join(resources, 'lnreader_network_security.xml'), androidConfig);
    return config;
  }]);
};
