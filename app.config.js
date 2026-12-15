// Generate each edition in a separate checkout so native projects never share app data.
module.exports = ({ config }) => {
  const edition = process.env.EXPO_PUBLIC_LNREADER_EDITION ?? 'store';
  if (edition === 'store') return config;
  if (edition !== 'community') throw new Error('Unknown LNReader edition');
  return {
    ...config,
    name: 'LNReader Community',
    version: '0.2.0',
    ios: { ...config.ios, buildNumber: '2', bundleIdentifier: config.ios.bundleIdentifier + '.community' },
    android: { ...config.android, versionCode: 2, package: config.android.package + '.community' },
  };
};
