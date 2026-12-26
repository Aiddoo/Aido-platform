import fs from 'node:fs';
import path from 'node:path';

import type { ConfigContext, ExpoConfig } from 'expo/config';
import { match } from 'ts-pattern';
import { z } from 'zod';

import enNativeLocale from './native-locales/en.json';
import koNativeLocale from './native-locales/ko.json';
import { version } from './package.json';
// 설정 파일은 Node가 바로 읽어 확장자를 적어야 하고, 다른 파일을 import하지 않는 src 파일만 가져올 수 있다
import { APP_ENVIRONMENTS, type AppEnvironment } from './src/shared/config/app-environment.ts';
import splashYarn from './src/shared/constants/splash-yarn.json';

const appEnvironmentSchema = z.enum(APP_ENVIRONMENTS);
// APP_ENV가 없을 때만 본다. Jest는 test, expo start는 development, 번들 내보내기는 production을 넣는다
const nodeEnvironmentSchema = z.enum(['development', 'test', 'production']);

interface EnvironmentConfig {
  name: string;
  bundleIdentifier: string;
  packageName: string;
  scheme: string;
  apiUrl: string;
}

const PROJECT_SLUG = 'aido';
const OWNER = 'aido-team';

const APP_NAME = 'Aido';
const BUNDLE_IDENTIFIER = 'com.aido.mobile';
const PACKAGE_NAME = 'com.aido.mobile';
const SCHEME = 'aido';

// 홈 화면 앱 이름 (iOS CFBundleDisplayName, Android app_name). 권한 안내 문구는 native-locales/*.json 한 벌을 모든 환경이 공유한다.
const DISPLAY_NAMES: Record<AppEnvironment, { ko: string; en: string }> = {
  production: { ko: '아이두', en: 'Aido' },
  preview: { ko: '아이두 Preview', en: 'Aido Preview' },
  development: { ko: '아이두 Dev', en: 'Aido Development' },
};

// 환경마다 번들 id가 달라 Firebase iOS 앱도 다르다. 로컬에서 서로 덮어쓰지 않게 파일을 나눈다.
// Android google-services.json은 한 파일에 패키지별 client가 함께 들어 있어 하나를 쓴다.
const GOOGLE_SERVICE_INFO_PLISTS: Record<AppEnvironment, string> = {
  production: 'GoogleService-Info.plist',
  preview: 'GoogleService-Info.preview.plist',
  development: 'GoogleService-Info.development.plist',
};

// Apple 개발자 팀. prebuild가 서명 팀을 프로젝트에 넣어 로컬 기기 빌드가 자동 서명된다.
const APPLE_TEAM_ID = '6XKZSBB9HH';

const BRAND_COLOR = '#FF6B43';
// 로그인 첫 화면의 바탕(global.css의 --accent-hero)과 같은 값
const SPLASH_COLORS = { light: '#fb5a31', dark: '#d8451f' };

// 초대 링크 https://aido.kr/i/{inviteCode} (AASA·assetlinks는 랜딩이 /i/* 만 연다)
const INVITE_LINK_HOST = 'aido.kr';
const INVITE_LINK_PATH_PREFIX = '/i/';

// 카카오 Android SDK는 Maven Central이 아닌 카카오 저장소에 있다
const KAKAO_MAVEN_REPOSITORY = 'https://devrepo.kakao.com/nexus/content/groups/public/';
// 카카오톡 공유가 카카오톡 설치 여부를 확인할 때 쓰는 스킴
const KAKAO_QUERY_SCHEMES = ['kakaokompassauth', 'kakaolink', 'kakaoplus'];

// Assets
const ICON = './assets/images/icon.png';
const IOS_ICON = {
  light: ICON,
  dark: './assets/images/icon-dark.png',
  tinted: './assets/images/icon-tinted.png',
};
const ADAPTIVE_ICON = './assets/images/adaptive-icon.png';
const ADAPTIVE_ICON_MONOCHROME = './assets/images/adaptive-icon-monochrome.png';
const SPLASH = './assets/images/splash-icon.png';
const NOTIFICATION_ICON = './assets/images/notification-icon.png';

// Android 대체 아이콘은 light 한 장만 쓴다. 어두운 모양과 색조 모양은 iOS 18부터다
const premiumAppIcon = (fileName: string) => ({
  image: {
    light: `./assets/premium-app-icons/${fileName}.png`,
    dark: `./assets/premium-app-icons/${fileName}-dark.png`,
    tinted: `./assets/premium-app-icons/${fileName}-tinted.png`,
  },
});

// Android 위젯의 시스템 갱신 주기. Android가 허용하는 최소값(30분)이다
const ANDROID_WIDGET_UPDATE_PERIOD_MS = 30 * 60 * 1000;

// Environment

const PROJECT_ROOT = __dirname;

const restoreBase64File = ({
  envVar,
  outputPath,
  label,
}: {
  envVar: string | undefined;
  outputPath: string;
  label: string;
}) => {
  if (!envVar) {
    console.warn(`[eas] ${label} env var not set; skipping restore.`);
    return;
  }

  if (fs.existsSync(outputPath)) {
    return;
  }

  try {
    const cleaned = envVar.replace(/\s+/g, '');
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, Buffer.from(cleaned, 'base64'));
    console.log(`[eas] Restored ${label} to ${path.relative(PROJECT_ROOT, outputPath)}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`[eas] Failed to restore ${label}: ${message}`, { cause: error });
  }
};

const getEnvironmentConfig = (environment: AppEnvironment): EnvironmentConfig => {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL;

  return match(environment)
    .with('production', () => ({
      name: APP_NAME,
      bundleIdentifier: BUNDLE_IDENTIFIER,
      packageName: PACKAGE_NAME,
      scheme: SCHEME,
      apiUrl: apiUrl ?? 'https://api.aido.kr',
    }))
    .with('preview', () => ({
      name: `${APP_NAME} Preview`,
      bundleIdentifier: `${BUNDLE_IDENTIFIER}.preview`,
      packageName: `${PACKAGE_NAME}.preview`,
      scheme: `${SCHEME}-preview`,
      apiUrl: apiUrl ?? 'https://api.aido.kr',
    }))
    .with('development', () => ({
      name: `${APP_NAME} Development`,
      bundleIdentifier: `${BUNDLE_IDENTIFIER}.dev`,
      packageName: `${PACKAGE_NAME}.dev`,
      scheme: `${SCHEME}-dev`,
      apiUrl: apiUrl ?? 'http://localhost:8080',
    }))
    .exhaustive();
};

/** 모르는 APP_ENV·NODE_ENV는 개발로 내려가지 않고 설정을 읽을 때 실패한다 */
export function resolveAppEnvironment({
  appEnv,
  nodeEnv,
}: {
  appEnv: string | undefined;
  nodeEnv: string | undefined;
}): AppEnvironment {
  if (appEnv !== undefined) {
    const parsed = appEnvironmentSchema.safeParse(appEnv);
    if (!parsed.success) {
      throw new Error(
        `APP_ENV는 ${appEnvironmentSchema.options.join('·')} 중 하나입니다(받은 값: '${appEnv}').`,
      );
    }
    return parsed.data;
  }
  const parsedNodeEnv = nodeEnvironmentSchema.safeParse(nodeEnv ?? 'development');
  if (!parsedNodeEnv.success) {
    throw new Error(
      `APP_ENV가 없어 NODE_ENV(${nodeEnvironmentSchema.options.join('·')})로 정하는데 모르는 값입니다(받은 값: '${nodeEnv}').`,
    );
  }
  return parsedNodeEnv.data === 'production' ? 'production' : 'development';
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const env = resolveAppEnvironment({
    appEnv: process.env.APP_ENV,
    nodeEnv: process.env.NODE_ENV,
  });
  const isDevelopment = env === 'development';
  const isProduction = env === 'production';

  const configuredProjectId: unknown = config.extra?.eas?.projectId;
  const EAS_PROJECT_ID =
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ??
    (typeof configuredProjectId === 'string' ? configuredProjectId : undefined);

  restoreBase64File({
    envVar: process.env.GOOGLE_SERVICES_JSON,
    outputPath: path.resolve(PROJECT_ROOT, 'google-services.json'),
    label: 'google-services.json',
  });

  const googleServiceInfoPlist = GOOGLE_SERVICE_INFO_PLISTS[env];
  restoreBase64File({
    envVar: process.env.GOOGLE_SERVICES_INFO_PLIST,
    outputPath: path.resolve(PROJECT_ROOT, googleServiceInfoPlist),
    label: googleServiceInfoPlist,
  });

  const envConfig = getEnvironmentConfig(env);
  // 키가 없는 로컬 빌드는 카카오 공유 없이(OS 공유로) 동작한다
  const kakaoNativeAppKey = process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;

  // 홈 위젯 데이터 공유용 App Group — 번들 id를 따라 환경별로 분리된다
  const appGroupIdentifier = `group.${envConfig.bundleIdentifier}`;

  return {
    ...config,

    // Basic Info
    name: envConfig.name,
    slug: PROJECT_SLUG,
    owner: OWNER,
    version,
    scheme: envConfig.scheme,
    // 최상위 orientation은 Android MainActivity까지 세로로 묶어 펼친 폴더블·태블릿이 레터박스가 된다. iPhone 세로는 ios.infoPlist가, Android 휴대폰 세로는 앱이 실행 중에(useOrientationLock) 정한다

    // Branding
    icon: ICON,
    userInterfaceStyle: 'automatic',

    // 홈 화면 앱 이름(iOS CFBundleDisplayName, Android app_name), iOS 권한 다이얼로그 문구(InfoPlist.strings)와 위젯 갤러리 이름·설명 다국어
    locales: {
      ko: {
        ios: { CFBundleDisplayName: DISPLAY_NAMES[env].ko, ...koNativeLocale.ios },
        android: { app_name: DISPLAY_NAMES[env].ko, ...koNativeLocale.android },
      },
      en: {
        ios: { CFBundleDisplayName: DISPLAY_NAMES[env].en, ...enNativeLocale.ios },
        android: { app_name: DISPLAY_NAMES[env].en, ...enNativeLocale.android },
      },
    },

    // iOS
    ios: {
      icon: IOS_ICON,
      appStoreUrl: 'https://apps.apple.com/app/id6757722325',
      supportsTablet: true,
      bundleIdentifier: envConfig.bundleIdentifier,
      appleTeamId: APPLE_TEAM_ID,
      usesAppleSignIn: true,
      // 운영 앱만 aido.kr AASA에 등록돼 있다
      ...(isProduction && { associatedDomains: [`applinks:${INVITE_LINK_HOST}`] }),
      googleServicesFile: `./${googleServiceInfoPlist}`,
      config: {
        // false: HTTPS만 사용, 커스텀 암호화 없음 (App Store 제출 시 수출 규정 질문 스킵)
        usesNonExemptEncryption: false,
      },
      infoPlist: {
        // iPhone만 세로다. iPad는 supportsTablet이면 플러그인이 네 방향을 넣는다(UISupportedInterfaceOrientations~ipad)
        UISupportedInterfaceOrientations: [
          'UIInterfaceOrientationPortrait',
          'UIInterfaceOrientationPortraitUpsideDown',
        ],
        UIViewControllerBasedStatusBarAppearance: true,
        ...(kakaoNativeAppKey && { LSApplicationQueriesSchemes: KAKAO_QUERY_SCHEMES }),
        CFBundleAllowMixedLocalizations: true,
        // CFBundleLocalizations는 expo-localization 플러그인(supportedLocales)이 설정
        // 언어별 문구는 native-locales/{ko,en}.json이 덮어쓴다. 기본값은 ko.json을 그대로 쓴다.
        NSMicrophoneUsageDescription: koNativeLocale.ios.NSMicrophoneUsageDescription,
        NSSpeechRecognitionUsageDescription: koNativeLocale.ios.NSSpeechRecognitionUsageDescription,
        // 앱이 사진을 직접 읽지 않아도 포함된 SDK가 사진 보관함 API를 참조해 App Store 업로드에 읽기 문구가 필요하다(ITMS-90683).
        NSPhotoLibraryUsageDescription: koNativeLocale.ios.NSPhotoLibraryUsageDescription,
        // 공유 시트의 "이미지 저장"이 사진 보관함에 추가할 때 쓴다.
        NSPhotoLibraryAddUsageDescription: koNativeLocale.ios.NSPhotoLibraryAddUsageDescription,
        ...(isDevelopment && {
          NSAppTransportSecurity: {
            NSAllowsArbitraryLoads: true,
            NSExceptionDomains: {
              localhost: {
                NSExceptionAllowsInsecureHTTPLoads: true,
                NSIncludesSubdomains: true,
              },
            },
          },
        }),
      },
      entitlements: {
        'aps-environment': isProduction ? 'production' : 'development',
        // 홈 위젯(expo-widgets)과 스냅샷 공유 — 위젯 확장 타깃의 그룹은 플러그인이 설정
        'com.apple.security.application-groups': [appGroupIdentifier],
      },
    },

    // Android
    android: {
      playStoreUrl: 'https://play.google.com/store/apps/details?id=com.aido.mobile',
      package: envConfig.packageName,
      adaptiveIcon: {
        foregroundImage: ADAPTIVE_ICON,
        monochromeImage: ADAPTIVE_ICON_MONOCHROME,
        backgroundColor: BRAND_COLOR,
      },
      intentFilters: [
        {
          action: 'VIEW',
          data: [
            { scheme: envConfig.scheme, host: 'auth', pathPrefix: '/kakao' },
            { scheme: envConfig.scheme, host: 'auth', pathPrefix: '/naver' },
            { scheme: envConfig.scheme, host: 'auth', pathPrefix: '/google' },
          ],
          category: ['BROWSABLE', 'DEFAULT'],
        },
        // 초대 링크 App Links. OAuth 콜백 필터와 분리해 기존 auth 경로는 그대로 둔다
        ...(isProduction
          ? [
              {
                action: 'VIEW',
                autoVerify: true,
                data: [
                  { scheme: 'https', host: INVITE_LINK_HOST, pathPrefix: INVITE_LINK_PATH_PREFIX },
                ],
                category: ['BROWSABLE', 'DEFAULT'],
              },
            ]
          : []),
      ],
      permissions: [
        'RECORD_AUDIO',
        'VIBRATE',
        'RECEIVE_BOOT_COMPLETED',
        'POST_NOTIFICATIONS',
        'READ_CALENDAR',
      ],
      // 광고 SDK가 없어 광고 ID를 쓰지 않는다. Firebase Analytics(play-services-measurement-api)가
      // 병합하는 광고 ID 권한을 빼서 Play Console 광고 ID 신고를 "아니요"로 유지한다.
      blockedPermissions: [
        'com.google.android.gms.permission.AD_ID',
        'android.permission.ACCESS_ADSERVICES_AD_ID',
        'android.permission.ACCESS_ADSERVICES_ATTRIBUTION',
        // expo-secure-store가 끌어오는 androidx.biometric이 더한다. 생체 인증 잠금(requireAuthentication)을 쓰지 않는다.
        'android.permission.USE_BIOMETRIC',
        'android.permission.USE_FINGERPRINT',
        // expo-file-system·expo-image가 더한다. 녹음과 공유 이미지는 앱 전용 폴더만 쓰고 외부 저장소를 읽거나 쓰지 않는다.
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        // expo-network가 더한다. 온라인 여부는 ConnectivityManager로만 읽는다. Play는 이 권한을 android.hardware.wifi
        // 필수 기능으로 보고 Wi-Fi 없는 기기(태블릿·Desktop·XR)에서 설치를 막는다.
        'android.permission.ACCESS_WIFI_STATE',
        // expo-location이 더한다. 날씨는 약 5km 격자라 대략적 위치(COARSE)로 충분하다. Play는 정확한 위치에
        // 데이터 보안 신고와 별도 권한 신고(2027-01-27 의무)를 요구하므로 대략적 위치만 받는다.
        'android.permission.ACCESS_FINE_LOCATION',
        // expo-calendar가 더한다. 캘린더 가져오기는 일정을 읽기만 한다.
        'android.permission.WRITE_CALENDAR',
        // 기본 템플릿이 넣는다. 개발 메뉴(expo-dev-menu debug)만 쓰므로 개발 빌드에는 남긴다.
        ...(isDevelopment ? [] : ['android.permission.SYSTEM_ALERT_WINDOW']),
      ],
      googleServicesFile: './google-services.json',
    },

    // Plugins
    plugins: [
      './plugins/withJitpackFilter',
      './plugins/withGradleJvmArgs',
      './plugins/withAndroidDensityConfigChange',
      './plugins/withAndroidRestoredIntentReset',
      ['./plugins/withAndroidAccentColor', { color: BRAND_COLOR }],
      [
        'expo-localization',
        {
          // iOS CFBundleLocalizations + Android locales_config.xml(13+ 앱별 언어) 생성
          supportedLocales: ['ko', 'en'],
          // 시스템 언어 변경 시 액티비티 재시작 없이 JS(i18n)가 처리
          allowDynamicLocaleChangesAndroid: true,
        },
      ],
      [
        '@react-native-firebase/app',
        {
          ios: {
            disableSPM: true,
          },
        },
      ],
      './plugins/withFirebaseInitialization',
      '@react-native-community/datetimepicker',
      [
        '@sentry/react-native/expo',
        {
          url: 'https://sentry.io/',
          organization: 'redband',
          project: 'aido-mobile-production',
        },
      ],
      [
        'expo-build-properties',
        {
          ios: {
            // 켜면 TrueSheet가 RNScreens의 비공개 헤더를 찾아 isDismissible이 늘 NO가 되고, 시트가 떠 있을 때 위젯·알림 주소가 열리지 않는다
            usePrecompiledModules: false,
            useFrameworks: 'static',
            forceStaticLinking: ['RNFBApp', 'RNFBAnalytics'],
          },
          android: {
            // WorkManager가 저장해 둔 작업의 merger를 리플렉션으로 되살린다. 줄이면 Release에서 위젯이 불러오는 중에 멈춘다(#864)
            extraProguardRules:
              '-keep class * extends androidx.work.InputMerger { public <init>(); }',
            ...(isDevelopment && { usesCleartextTraffic: true }),
            extraMavenRepos: [KAKAO_MAVEN_REPOSITORY],
          },
        },
      ],
      ...(kakaoNativeAppKey
        ? [
            [
              '@react-native-kakao/core',
              {
                nativeAppKey: kakaoNativeAppKey,
                // 카카오톡 공유 메시지 버튼(kakao{KEY}://kakaolink)이 앱을 열게 한다
                android: { forwardKakaoLinkIntentFilterToMainActivity: true },
                ios: {},
              },
            ] satisfies [string, Record<string, unknown>],
          ]
        : []),

      'expo-router',

      [
        'expo-splash-screen',
        {
          image: SPLASH,
          // 첫 화면이 그리는 실타래와 지름이 같아야 넘어가는 순간이 보이지 않는다
          imageWidth: splashYarn.diameter,
          backgroundColor: SPLASH_COLORS.light,
          dark: { backgroundColor: SPLASH_COLORS.dark },
        },
      ],
      './plugins/withIosSplashBundleImages',

      [
        'expo-font',
        {
          fonts: [
            './assets/fonts/WantedSans-Regular.ttf',
            './assets/fonts/WantedSans-Medium.ttf',
            './assets/fonts/WantedSans-SemiBold.ttf',
            './assets/fonts/WantedSans-Bold.ttf',
          ],
        },
      ],

      [
        'expo-notifications',
        {
          icon: NOTIFICATION_ICON,
          color: BRAND_COLOR,
        },
      ],

      [
        'expo-location',
        {
          // 언어별 문구는 native-locales/{ko,en}.json이 덮어쓴다. 기본값은 ko.json을 그대로 쓴다.
          locationWhenInUsePermission: koNativeLocale.ios.NSLocationWhenInUseUsageDescription,
          // 날씨는 약 5km 격자라 정확한 위치 임시 요청과 동작 감지 권한을 넣지 않는다. Android 정확한 위치 권한은 blockedPermissions가 뺀다.
          locationFullAccuracyPermission: false,
          motionUsagePermission: false,
          locationAlwaysAndWhenInUsePermission: false,
          locationAlwaysPermission: false,
          isIosBackgroundLocationEnabled: false,
          isAndroidBackgroundLocationEnabled: false,
        },
      ],

      [
        'expo-calendar',
        {
          // 언어별 문구는 native-locales/{ko,en}.json이 덮어쓴다. 기본값은 ko.json을 그대로 쓴다.
          calendarPermission: koNativeLocale.ios.NSCalendarsFullAccessUsageDescription,
          // 일정을 읽기만 해 미리 알림 권한을 넣지 않는다.
          remindersPermission: false,
        },
      ],

      // 생체 인증 잠금(requireAuthentication)을 쓰지 않으므로 플러그인 기본 Face ID 영어 문구를 넣지 않는다.
      ['expo-secure-store', { faceIDPermission: false }],
      'expo-sharing',
      'expo-system-ui',
      'expo-web-browser',

      // expo-audio 플러그인은 등록하지 않는다. 기본값이 백그라운드 재생(iOS audio 모드, Android 전경 서비스)을
      // 켜는데, 앱은 화면을 보는 동안만 듣고 재생한다. 마이크 권한과 문구는 아래 플러그인이 넣는다.
      [
        'expo-speech-recognition',
        {
          // 언어별 문구는 native-locales/{ko,en}.json이 덮어쓴다. 기본값은 ko.json을 그대로 쓴다.
          microphonePermission: koNativeLocale.ios.NSMicrophoneUsageDescription,
          speechRecognitionPermission: koNativeLocale.ios.NSSpeechRecognitionUsageDescription,
          androidSpeechServicePackages: [
            'com.google.android.googlequicksearchbox',
            'com.google.android.tts',
            // 기기 안 인식(Android System Intelligence)
            'com.google.android.as',
          ],
        },
      ],
      [
        'expo-quick-actions/icon/plugin',
        {
          scottish_fold: premiumAppIcon('scottish-fold'),
          orange_tabby: premiumAppIcon('orange-tabby'),
          black_cat: premiumAppIcon('black-cat'),
          white_cat: premiumAppIcon('white-cat'),
          siamese: premiumAppIcon('siamese'),
          russian_blue: premiumAppIcon('russian-blue'),
          cream_cat: premiumAppIcon('cream-cat'),
          tuxedo_cat: premiumAppIcon('tuxedo-cat'),
        },
      ],

      [
        'expo-widgets',
        {
          bundleIdentifier: `${envConfig.bundleIdentifier}.ExpoWidgetsTarget`,
          groupIdentifier: appGroupIdentifier,
          // Android 위젯은 아래 react-native-android-widget이 맡는다. 기본값이 false여도 이유를 남겨 둔다
          enableAndroid: false,
          // displayName·description은 위젯 확장의 Localizable.strings 키다.
          // 번역은 native-locales/{ko,en}.json의 ios["Localizable.strings"]에 둔다.
          widgets: [
            {
              name: 'AidoTodayList',
              displayName: '오늘 할 일',
              description: '오늘의 할 일과 체크 여부를 홈 화면에서 바로 확인해요',
              ios: {
                initialLayout: './src/features/device/widget/components/widgets.ios.tsx',
                supportedFamilies: ['systemSmall', 'systemMedium', 'systemLarge'],
                // 주황 판이 위젯 가장자리까지 간다. 안쪽 여백은 위젯이 직접 둔다
                contentMarginsDisabled: true,
              },
            },
            {
              name: 'AidoCalendar',
              displayName: '달력',
              description: '할 일을 다 한 날을 달력에서 봐요',
              ios: {
                initialLayout: './src/features/device/widget/components/widgets.ios.tsx',
                supportedFamilies: ['systemSmall', 'systemMedium', 'systemLarge'],
                contentMarginsDisabled: true,
              },
            },
          ],
        },
      ],
      [
        'react-native-android-widget',
        {
          // label·description 문자열은 native-locales/{ko,en}.json의 android 항목이다.
          // description 값은 values/의 기본값이 아래 fallback 플러그인(en)으로 교체된다.
          widgets: [
            {
              name: 'AidoTodaySummary',
              label: '@string/widget_aidotodaysummary_label',
              description: '오늘 남은 할 일 수와 다음 할 일을 한눈에 봐요',
              minWidth: '110dp',
              minHeight: '110dp',
              targetCellWidth: 2,
              targetCellHeight: 2,
              resizeMode: 'none',
              updatePeriodMillis: ANDROID_WIDGET_UPDATE_PERIOD_MS,
            },
            {
              name: 'AidoTodayList',
              label: '@string/widget_aidotodaylist_label',
              description: '오늘 남은 할 일을 홈 화면에서 봐요',
              minWidth: '250dp',
              minHeight: '110dp',
              targetCellWidth: 4,
              targetCellHeight: 2,
              resizeMode: 'none',
              updatePeriodMillis: ANDROID_WIDGET_UPDATE_PERIOD_MS,
            },
            {
              name: 'AidoTodayLarge',
              label: '@string/widget_aidotodaylarge_label',
              description: '오늘 할 일을 시각 순서로 보고 바로 만들어요',
              minWidth: '250dp',
              minHeight: '250dp',
              targetCellWidth: 4,
              targetCellHeight: 4,
              resizeMode: 'none',
              updatePeriodMillis: ANDROID_WIDGET_UPDATE_PERIOD_MS,
            },
            {
              name: 'AidoCalendar',
              label: '@string/widget_aidocalendar_label',
              description: '할 일을 다 한 날을 달력에서 봐요',
              minWidth: '110dp',
              minHeight: '110dp',
              targetCellWidth: 2,
              targetCellHeight: 2,
              resizeMode: 'none',
              updatePeriodMillis: ANDROID_WIDGET_UPDATE_PERIOD_MS,
            },
            {
              name: 'AidoCalendarWide',
              label: '@string/widget_aidocalendarwide_label',
              description: '할 일을 다 한 날을 달력에서 봐요',
              minWidth: '250dp',
              minHeight: '110dp',
              targetCellWidth: 4,
              targetCellHeight: 2,
              resizeMode: 'none',
              updatePeriodMillis: ANDROID_WIDGET_UPDATE_PERIOD_MS,
            },
          ],
        },
      ],
      // 기기 언어가 ko·en이 아니어도 위젯 이름을 찾도록 en 문자열을 Android 기본 values/에 둔다
      ['./plugins/withAndroidFallbackLocaleStrings', { locale: 'en' }],
    ],

    // Experiments
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
    },

    ...(EAS_PROJECT_ID && {
      updates: {
        url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
      },
    }),
    runtimeVersion: {
      policy: 'fingerprint',
    },

    extra: {
      ...config.extra,
      env,
      apiUrl: envConfig.apiUrl,
      devMachineIp: process.env.EXPO_PUBLIC_DEV_MACHINE_IP,
      revenueCatAppleApiKey: process.env.REVENUECAT_APPLE_API_KEY,
      revenueCatGoogleApiKey: process.env.REVENUECAT_GOOGLE_API_KEY,
      // 테스트 키는 개발 빌드에서만 쓴다. 운영·프리뷰 번들에 싣지 않는다
      ...(isDevelopment && { revenueCatTestApiKey: process.env.REVENUECAT_TEST_API_KEY }),
      sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
      kakaoNativeAppKey,
      // dev에서 Sentry 전송을 강제로 켜는 플래그(테스트 버튼 검증용). 평소 미설정 → dev는 전송 안 함.
      sentryDebug: process.env.EXPO_PUBLIC_SENTRY_DEBUG === 'true',
    },
  };
};
