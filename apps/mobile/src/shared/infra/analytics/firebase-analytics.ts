import {
  getAnalytics,
  getAppInstanceId,
  resetAnalyticsData,
  setDefaultEventParameters,
  setUserId,
  setUserProperties,
  setUserProperty,
} from '@react-native-firebase/analytics';
import {
  CLEARED_USER_PROPERTIES,
  INTERNAL_TRAFFIC_EVENT_PARAMETERS,
  type TelemetryData,
  type UserPropertyMap,
} from '@src/core/observability/telemetry-keys';
import type { AppLogger } from '@src/core/ports/app-logger';
import type { TrackArguments } from '@src/shared/analytics/schemas/analytics-event.schema';
import type { AppAnalytics } from '@src/shared/analytics/track';
import { mapValues } from 'es-toolkit';

import { FIREBASE_ANALYTICS_LOG_EVENT } from './firebase-analytics-log-events';

function toFirebaseParams(params: TrackArguments[1]) {
  if (params == null) {
    return undefined;
  }
  // GA4의 이벤트 측정기준에서 boolean이 (not set)으로 집계되는 것을 막는다.
  return mapValues(params, (value) => (typeof value === 'boolean' ? String(value) : value));
}

function invokeAsync(
  logger: AppLogger,
  logEvent: string,
  operation: () => Promise<unknown>,
  metadata?: TelemetryData,
): void {
  // SDK 오류에는 입력값이 섞일 수 있어 이벤트 이름과 속성 키만 기록한다
  const warn = () => {
    try {
      logger.warn(logEvent, metadata);
    } catch {
      // 분석과 로그가 동시에 실패해도 사용자 작업은 계속한다
    }
  };
  try {
    operation().catch(warn);
  } catch {
    // RNFirebase가 Promise를 반환하기 전에 인자 검증에서 실패할 수 있다
    warn();
  }
}

/** RNFirebase v26 modular `logEvent`는 native Promise를 반환하지 않아 instance method로 호출해 동기 예외와 rejection을 포트 안에서 격리한다 */
export function createFirebaseAnalytics(logger: AppLogger): AppAnalytics {
  const firebaseAnalytics = getAnalytics();

  return {
    trackEvent: (...[eventName, params]) => {
      invokeAsync(
        logger,
        FIREBASE_ANALYTICS_LOG_EVENT.TRACK_EVENT_FAILED,
        () => firebaseAnalytics.logEvent(eventName, toFirebaseParams(params)),
        { eventName },
      );
    },
    trackScreenView: (screenName) => {
      invokeAsync(
        logger,
        FIREBASE_ANALYTICS_LOG_EVENT.TRACK_SCREEN_VIEW_FAILED,
        () =>
          firebaseAnalytics.logEvent('screen_view', {
            screen_name: screenName,
            screen_class: screenName,
          }),
        { eventName: 'screen_view' },
      );
    },
    setUserId: (userId: string | null): void => {
      invokeAsync(logger, FIREBASE_ANALYTICS_LOG_EVENT.SET_USER_ID_FAILED, () =>
        setUserId(firebaseAnalytics, userId),
      );
    },
    setUserProperties: (properties: UserPropertyMap): void => {
      for (const [key, value] of Object.entries(properties)) {
        invokeAsync(
          logger,
          FIREBASE_ANALYTICS_LOG_EVENT.SET_USER_PROPERTY_FAILED,
          () => setUserProperty(firebaseAnalytics, key, String(value)),
          { key },
        );
      }
    },
    clearUser: (): void => {
      invokeAsync(logger, FIREBASE_ANALYTICS_LOG_EVENT.SET_USER_ID_FAILED, () =>
        setUserId(firebaseAnalytics, null),
      );
      invokeAsync(logger, FIREBASE_ANALYTICS_LOG_EVENT.CLEAR_USER_FAILED, () =>
        setUserProperties(firebaseAnalytics, CLEARED_USER_PROPERTIES),
      );
    },
    resetData: (): void => {
      invokeAsync(logger, FIREBASE_ANALYTICS_LOG_EVENT.RESET_DATA_FAILED, () =>
        resetAnalyticsData(firebaseAnalytics),
      );
    },
    getAnalyticsId: (): Promise<string | null> => getAppInstanceId(firebaseAnalytics),
  };
}

// iOS는 AppDelegate에서 Firebase 초기화 직후 같은 기본 매개변수를 설정한다.
export function markFirebaseTrafficAsInternal(logger: AppLogger): void {
  invokeAsync(logger, FIREBASE_ANALYTICS_LOG_EVENT.SET_DEFAULT_EVENT_PARAMETERS_FAILED, () =>
    setDefaultEventParameters(getAnalytics(), INTERNAL_TRAFFIC_EVENT_PARAMETERS),
  );
}
