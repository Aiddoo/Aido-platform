import type {
  AppEventName,
  AppEventParams,
  TrackArguments,
} from '@src/shared/analytics/schemas/analytics-event.schema';

interface AnalyticsRecord {
  readonly events: readonly TrackArguments[];
}

export function getTrackedEvents<Name extends AppEventName>(
  analytics: AnalyticsRecord,
  eventName: Name,
): AppEventParams<Name>[];
export function getTrackedEvents(analytics: AnalyticsRecord, eventName: AppEventName) {
  return analytics.events.filter(([name]) => name === eventName).map(([, params]) => params);
}
