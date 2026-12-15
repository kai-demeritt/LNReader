// Generate each edition in a separate checkout so native projects never share app data.
module.exports = ({ config }) => {
  const edition = process.env.EXPO_PUBLIC_LNREADER_EDITION ?? 'store';
  if (edition === 'store') return config;
  if (edition !== 'community') throw new Error('Unknown LNReader edition');
  return {
    ...config,
    name: 'LNReader Community',
    ios: { ...config.ios, bundleIdentifier: config.ios.bundleIdentifier + '.community' },
    android: { ...config.android, package: config.android.package + '.community' },
  };
};
