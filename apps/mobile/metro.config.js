const path = require('node:path');
const { escapeRegExp } = require('es-toolkit');
const { withUniwindConfig } = require('uniwind/metro');
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname);

// SVG transformer 설정
config.transformer = {
  ...config.transformer,
  babelTransformerPath: require.resolve('react-native-svg-transformer'),
};

config.resolver.assetExts = config.resolver.assetExts.filter((ext) => ext !== 'svg');
config.resolver.sourceExts = [...config.resolver.sourceExts, 'svg'];

// Block test-only files from production bundle
config.resolver.blockList = [
  ...(config.resolver.blockList ?? []),
  /.*\.test\.[jt]sx?$/,
  /.*\.spec\.[jt]sx?$/,
  /\/__tests__\//,
  // node_modules 안의 다른 패키지 src/testing(rxjs 등)은 막지 않는다
  new RegExp(`^${escapeRegExp(path.join(__dirname, 'src', 'testing'))}${escapeRegExp(path.sep)}`),
  /.*\.fixtures\.[jt]sx?$/,
];

module.exports = withUniwindConfig(config, {
  cssEntryFile: './global.css',
});
