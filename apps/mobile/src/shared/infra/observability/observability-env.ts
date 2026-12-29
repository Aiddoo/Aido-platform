import type { AppLogger } from '@src/core/ports/app-logger';
import type { AppAnalytics } from '@src/shared/analytics/track';
import { ENV } from '@src/shared/config/env';

import {
  createConsoleAnalytics,
  createFirebaseAnalytics,
  markFirebaseTrafficAsInternal,
} from '../analytics';

/** 어댑터 선택은 `ENV.TELEMETRY`(env.ts)를 따른다. 오류 보고기는 firebase를 끌어오지 않도록 `error-reporter`에 따로 둔다 */
export function createEnvironmentAnalytics(logger: AppLogger): AppAnalytics {
  if (ENV.TELEMETRY.usesVendorAdapters) {
    return createFirebaseAnalytics(logger);
  }
  if (process.env.EXPO_OS === 'android') {
    markFirebaseTrafficAsInternal(logger);
  }
  return createConsoleAnalytics();
}
