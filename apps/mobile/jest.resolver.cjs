const reanimatedResolver = require('react-native-reanimated/jest/resolver');
const reactNativeResolver = require(require('@react-native/jest-preset').resolver);

module.exports = (request, options) =>
  reanimatedResolver(request, {
    ...options,
    defaultResolver: (modulePath, nextOptions) =>
      reactNativeResolver(modulePath, { ...nextOptions, defaultResolver: options.defaultResolver }),
  });
