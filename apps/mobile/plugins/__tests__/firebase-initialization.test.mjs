import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const {
  configureAnalyticsDefaults,
  configureFirebaseAppDelegate,
} = require('../withFirebaseInitialization.js');

// Expo starts React Native in SceneDelegate, so RNFirebase's old factory.startReactNative anchor is absent.
const delegate = `internal import Expo
import React
import ReactAppDependencyProvider

@main
class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {
  public override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let delegate = ReactNativeDelegate()
    let factory = ExpoReactNativeFactory(delegate: delegate)
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}
`;

describe('configureFirebaseAppDelegate', () => {
  it('prebuild를 반복해도 Firebase와 기본 매개변수를 React Native보다 먼저 한 번만 설정한다', () => {
    // When
    const result = configureFirebaseAppDelegate(configureFirebaseAppDelegate(delegate));

    // Then
    assert.equal((result.match(/FirebaseApp\.configure\(\)/g) ?? []).length, 1);
    assert.equal((result.match(/Analytics\.setDefaultEventParameters\(/g) ?? []).length, 1);
    assert.ok(result.includes('import FirebaseAnalytics'));
    assert.ok(result.includes('forInfoDictionaryKey: "AidoAnalyticsDefaultEventParameters"'));
    const defaults = result.indexOf('Analytics.setDefaultEventParameters');
    assert.ok(result.indexOf('FirebaseApp.configure()') < defaults);
    assert.ok(defaults < result.indexOf('let delegate'));
  });

  it('기존 Firebase import를 중복하지 않고 CRLF를 보존한다', () => {
    // Given
    const input = delegate
      .replace('import React\n', 'import FirebaseCore\nimport FirebaseAnalytics\nimport React\n')
      .replaceAll('\n', '\r\n');

    // When
    const result = configureFirebaseAppDelegate(input);

    // Then
    assert.equal((result.match(/import FirebaseCore/g) ?? []).length, 1);
    assert.equal((result.match(/import FirebaseAnalytics/g) ?? []).length, 1);
    assert.ok(!/(?<!\r)\n/.test(result));
  });

  it('지원하지 않는 시작 코드에서는 Firebase를 누락하지 않고 prebuild를 중단한다', () => {
    // When
    const configure = () => configureFirebaseAppDelegate('class AppDelegate {}');

    // Then
    assert.throws(configure, /Unsupported/);
  });

  it('Firebase를 늦게 초기화하거나 중복 초기화하면 prebuild를 중단한다', () => {
    // Given
    const late = delegate.replace(
      '    return super',
      '    FirebaseApp.configure()\n    return super',
    );
    const duplicate = configureFirebaseAppDelegate(delegate).replace(
      '    let factory',
      '    FirebaseApp.configure()\n    let factory',
    );

    // When
    const configureLate = () => configureFirebaseAppDelegate(late);
    const configureTwice = () => configureFirebaseAppDelegate(duplicate);

    // Then
    assert.throws(configureLate, /once at launch entry/);
    assert.throws(configureTwice, /once at launch entry/);
  });
});

describe('configureAnalyticsDefaults', () => {
  it('개발용 설정을 재사용해도 운영 앱의 이벤트에 내부 트래픽 표시가 섞이지 않는다', () => {
    // Given
    const infoPlist = { CFBundleName: 'Aido' };
    const development = configureAnalyticsDefaults(infoPlist, { traffic_type: 'internal' });

    // When
    const production = configureAnalyticsDefaults(development, null);

    // Then
    assert.deepEqual(development.AidoAnalyticsDefaultEventParameters, { traffic_type: 'internal' });
    assert.deepEqual(production, infoPlist);
  });
});
