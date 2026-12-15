const { getDefaultConfig } = require('expo/metro-config');

// The worker has its own browser dependency graph and never imports native modules.
if (process.env.EXPO_PUBLIC_LNREADER_EDITION === 'community' || process.env.EXPO_PUBLIC_DEV_PLUGINS === '1') require('./scripts/build-worker.cjs');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('epub', 'pdf');

module.exports = config;
