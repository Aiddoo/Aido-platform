import type { AppLogger } from '@src/core/ports/app-logger';
import type {
  ForegroundPushPresentation,
  IosPushAuthorizationStatus,
  PushNotificationGateway,
  PushNotificationResponse,
  PushPermissionResponse,
  ReceivedPushNotification,
} from '@src/core/ports/push-notification-gateway';
import { SECOND_MS } from '@src/shared/constants/time-units';
import { getErrorMessage } from '@src/shared/errors';
import { t } from '@src/shared/i18n';
import { withTimeout } from 'es-toolkit';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';

import { IS_PHYSICAL_DEVICE } from '../device/device-info';
import { toOsPermission } from '../permission/to-os-permission';
import { PUSH_NOTIFICATION_LOG_EVENT } from './push-notification-log-events';

/** 서버가 보내는 푸시의 채널 id와 같다. 바꾸면 기존 설치의 채널과 어긋난다 */
const DEFAULT_CHANNEL_ID = 'default';
/** Expo 알림 문서의 Android 기본 채널 값이다 */
const CHANNEL_VIBRATION_PATTERN = [0, 250, 250, 250];
const CHANNEL_LIGHT_COLOR = '#FF231F7C';

/** APNs·FCM 등록이 끝나지 않으면 발급이 멈춘다. 다음 보고와 로그아웃이 기다리지 않게 끊는다 */
export const PUSH_TOKEN_ISSUE_TIMEOUT_MS = 15 * SECOND_MS;

const IOS_AUTHORIZATION_STATUS = {
  [Notifications.IosAuthorizationStatus.NOT_DETERMINED]: 'NOT_DETERMINED',
  [Notifications.IosAuthorizationStatus.DENIED]: 'DENIED',
  [Notifications.IosAuthorizationStatus.AUTHORIZED]: 'AUTHORIZED',
  [Notifications.IosAuthorizationStatus.PROVISIONAL]: 'PROVISIONAL',
  [Notifications.IosAuthorizationStatus.EPHEMERAL]: 'EPHEMERAL',
} as const satisfies Record<Notifications.IosAuthorizationStatus, IosPushAuthorizationStatus>;

function toPushPermissionResponse(
  response: Notifications.NotificationPermissionsStatus,
): PushPermissionResponse {
  return {
    ...toOsPermission(response),
    iosStatus: response.ios ? IOS_AUTHORIZATION_STATUS[response.ios.status] : null,
  };
}

function toPushNotificationResponse(
  response: Notifications.NotificationResponse,
): PushNotificationResponse {
  return {
    id: response.notification.request.identifier,
    actionIdentifier: response.actionIdentifier,
    data: response.notification.request.content.data ?? {},
  };
}

// iOS 앱 아이콘 배지는 안 읽은 수 조회 하나가 맞추므로 알림의 badge 값을 쓰지 않는다
const FOREGROUND_BEHAVIOR = {
  banner: {
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  },
  quiet: {
    shouldShowBanner: false,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  },
} as const satisfies Record<ForegroundPushPresentation, Notifications.NotificationBehavior>;

function presentAsBanner(): ForegroundPushPresentation {
  return 'banner';
}

/** Android 13+는 채널이 있어야 권한 창과 토큰 발급이 동작한다. 못 만들어도 권한 상태는 읽으므로 실패는 기록만 한다 */
async function ensureChannel(logger: AppLogger): Promise<void> {
  try {
    await Notifications.setNotificationChannelAsync(DEFAULT_CHANNEL_ID, {
      name: t('common:pushChannel.default'),
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: CHANNEL_VIBRATION_PATTERN,
      lightColor: CHANNEL_LIGHT_COLOR,
    });
  } catch (error) {
    logger.warn(PUSH_NOTIFICATION_LOG_EVENT.CHANNEL_SETUP_FAILED, {
      error: getErrorMessage(error),
    });
  }
}

/** 첫 알림을 놓치지 않게 앱이 그려지기 전인 여기서 표시 판단을 SDK에 건다. 정하기 전과 판단이 실패하면 배너다 */
export function createExpoPushNotificationGateway(logger: AppLogger): PushNotificationGateway {
  let decideForegroundPresentation: (
    notification: ReceivedPushNotification,
  ) => ForegroundPushPresentation = presentAsBanner;

  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      try {
        return FOREGROUND_BEHAVIOR[
          decideForegroundPresentation({ data: notification.request.content.data ?? {} })
        ];
      } catch {
        return FOREGROUND_BEHAVIOR.banner;
      }
    },
  });

  return {
    getPermission: async () => toPushPermissionResponse(await Notifications.getPermissionsAsync()),
    requestPermission: async () => {
      await ensureChannel(logger);
      return toPushPermissionResponse(await Notifications.requestPermissionsAsync());
    },
    getToken: async () => {
      await ensureChannel(logger);
      // 인자 없는 SDK는 OTA 매니페스트의 easConfig를 먼저 본다. 앱 설정의 EAS 프로젝트를 먼저 쓰려고 직접 찾는다
      const projectId =
        Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      // 시뮬레이터는 프로비저닝 프로파일이 없어 Expo가 APNs 환경을 자동으로 판별할 수 없다.
      const isIosSimulator = process.env.EXPO_OS === 'ios' && !IS_PHYSICAL_DEVICE;
      const token = await withTimeout(
        () =>
          Notifications.getExpoPushTokenAsync({
            projectId,
            development: isIosSimulator ? true : undefined,
          }),
        PUSH_TOKEN_ISSUE_TIMEOUT_MS,
      );
      return token.data;
    },
    subscribeToken: (listener) => {
      const subscription = Notifications.addPushTokenListener(() => listener());
      return () => subscription.remove();
    },
    subscribeReceived: (listener) => {
      const subscription = Notifications.addNotificationReceivedListener((notification) =>
        listener({ data: notification.request.content.data ?? {} }),
      );
      return () => subscription.remove();
    },
    subscribeResponse: (listener) => {
      const subscription = Notifications.addNotificationResponseReceivedListener((response) =>
        listener(toPushNotificationResponse(response)),
      );
      return () => subscription.remove();
    },
    getLastResponse: () => {
      const response = Notifications.getLastNotificationResponse();
      return response == null ? null : toPushNotificationResponse(response);
    },
    clearLastResponse: () => Notifications.clearLastNotificationResponse(),
    setCategories: (categories) =>
      Notifications.setNotificationCategoriesAsync(
        categories.map(({ identifier, actions }) => ({
          identifier,
          actions: actions.map(({ identifier, title, opensAppToForeground }) => ({
            identifier,
            buttonTitle: title,
            options: { opensAppToForeground },
          })),
        })),
      ),
    setBadgeCount: async (count) => {
      // Android에서 0을 보내면 알림 센터의 모든 알림이 지워진다.
      if (process.env.EXPO_OS === 'ios') {
        await Notifications.setBadgeCountAsync(count);
      }
    },
    dismissDelivered: async () => {
      await Notifications.dismissAllNotificationsAsync();
    },
    dismissNotification: async (identifier) => {
      await Notifications.dismissNotificationAsync(identifier);
    },
    setForegroundPresentation: (decide) => {
      decideForegroundPresentation = decide;
      return () => {
        if (decideForegroundPresentation === decide) {
          decideForegroundPresentation = presentAsBanner;
        }
      };
    },
  };
}
