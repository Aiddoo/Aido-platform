const fs = require('node:fs/promises');
const {
  CodeGenerator,
  IOSConfig,
  withDangerousMod,
  withInfoPlist,
} = require('expo/config-plugins');

const defaultParametersKey = 'AidoAnalyticsDefaultEventParameters';

function configureAnalyticsDefaults(infoPlist, defaultEventParameters) {
  const updated = { ...infoPlist };
  if (defaultEventParameters == null) {
    delete updated[defaultParametersKey];
  } else {
    updated[defaultParametersKey] = defaultEventParameters;
  }
  return updated;
}

/**
 * RNFirebase 26.4's plugin does not recognize Expo's scene-based AppDelegate.
 * Configure the default native Firebase app before constructing the React Native factory.
 * Fail prebuild if the template changes instead of silently shipping without Firebase.
 */
function configureFirebaseAppDelegate(contents) {
  const launch =
    /public override func application\(\s*_ application: UIApplication,\s*didFinishLaunchingWithOptions launchOptions: \[UIApplication\.LaunchOptionsKey: Any\]\? = nil\s*\) -> Bool \{\r?\n/;
  const match = launch.exec(contents);
  if (!match) {
    throw new Error('[withFirebaseInitialization] Unsupported Swift AppDelegate launch method.');
  }

  const newline = contents.includes('\r\n') ? '\r\n' : '\n';
  const insertion = match.index + match[0].length;
  const calls = contents.match(/FirebaseApp\.configure\s*\(/g) ?? [];
  if (calls.length > 0) {
    if (calls.length !== 1 || !/^\s*FirebaseApp\.configure\(\)/.test(contents.slice(insertion))) {
      throw new Error(
        '[withFirebaseInitialization] Firebase must be configured once at launch entry.',
      );
    }
  } else {
    contents = `${contents.slice(0, insertion)}    FirebaseApp.configure()${newline}${newline}${contents.slice(insertion)}`;
  }

  for (const moduleName of ['FirebaseCore', 'FirebaseAnalytics']) {
    if (!contents.split(newline).includes(`import ${moduleName}`)) {
      contents = `import ${moduleName}${newline}${contents}`;
    }
  }

  // 설정 직후에 표시하면 iOS의 JS 브리지에 Promise 콜백을 만들지 않는다.
  const result = CodeGenerator.mergeContents({
    src: contents.replaceAll('\r\n', '\n'),
    tag: 'aido-analytics-defaults',
    anchor: /^\s*FirebaseApp\.configure\(\)/,
    offset: 1,
    comment: '//',
    newSrc: [
      `    if let parameters = Bundle.main.object(forInfoDictionaryKey: "${defaultParametersKey}") as? [String: Any] {`,
      '      Analytics.setDefaultEventParameters(parameters)',
      '    }',
    ].join('\n'),
  });
  return result.contents.replaceAll('\n', newline);
}

function withFirebaseInitialization(config, { defaultEventParameters } = {}) {
  const configured = withInfoPlist(config, (mod) => {
    mod.modResults = configureAnalyticsDefaults(mod.modResults, defaultEventParameters);
    return mod;
  });
  // Register after RNFirebase: dangerous mods run in reverse registration order.
  // Its plugin then sees the existing initialization and does not skip with a warning.
  return withDangerousMod(configured, [
    'ios',
    async (config) => {
      const delegate = IOSConfig.Paths.getAppDelegate(config.modRequest.projectRoot);
      if (delegate.language !== 'swift') {
        throw new Error('[withFirebaseInitialization] Expected Expo Swift AppDelegate.');
      }
      await fs.writeFile(delegate.path, configureFirebaseAppDelegate(delegate.contents));
      return config;
    },
  ]);
}

module.exports = withFirebaseInitialization;
module.exports.configureFirebaseAppDelegate = configureFirebaseAppDelegate;
module.exports.configureAnalyticsDefaults = configureAnalyticsDefaults;
