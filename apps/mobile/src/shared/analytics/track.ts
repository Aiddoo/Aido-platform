import type { Analytics } from '@src/core/ports/analytics';
import type { AppLogger } from '@src/core/ports/app-logger';

import { ANALYTICS_LOG_EVENT } from './analytics-log-events';
import {
  analyticsEventSchemas,
  analyticsScreenNameSchema,
  type AppEventName,
  type TrackArguments,
} from './schemas/analytics-event.schema';

export type AppAnalytics = Analytics<TrackArguments>;

function warnTrackFailure(
  logger: Pick<AppLogger, 'warn'>,
  eventName: AppEventName | 'screen_view',
): void {
  try {
    logger.warn(ANALYTICS_LOG_EVENT.TRACK_EVENT_FAILED, { eventName });
  } catch {
    // 경고 기록이 실패해도 이미 저장한 작업을 되돌리지 않는다.
  }
}

export function createAppAnalytics(
  adapter: AppAnalytics,
  logger: Pick<AppLogger, 'warn'>,
): AppAnalytics {
  return {
    trackScreenView: (name) => {
      const parsed = analyticsScreenNameSchema.safeParse(name);
      if (!parsed.success) {
        warnTrackFailure(logger, 'screen_view');
        return;
      }
      try {
        adapter.trackScreenView(parsed.data);
      } catch {
        warnTrackFailure(logger, 'screen_view');
      }
    },
    setUserId: (userId) => adapter.setUserId(userId),
    setUserProperties: (properties) => adapter.setUserProperties(properties),
    clearUser: () => adapter.clearUser(),
    resetData: () => adapter.resetData(),
    getAnalyticsId: () => adapter.getAnalyticsId(),
    trackEvent: (...parameters) => {
      const [eventName, ...params] = parameters;
      if (typeof eventName !== 'string' || !Object.hasOwn(analyticsEventSchemas, eventName)) {
        return;
      }
      try {
        const parsed = analyticsEventSchemas[eventName].safeParse(params);
        if (!parsed.success) {
          warnTrackFailure(logger, eventName);
          return;
        }
        if (parsed.data.length === 1) {
          parameters[1] = parsed.data[0];
        }
        adapter.trackEvent(...parameters);
      } catch {
        warnTrackFailure(logger, eventName);
      }
    },
  };
}
