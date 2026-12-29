import type {
  AppEventName,
  AppEventParams,
} from '@src/shared/analytics/schemas/analytics-event.schema';

import type { AnalyticsStub } from './ports/analytics.stub';

type AnalyticsRecord = Pick<AnalyticsStub, 'events'>;

export function getTrackedEvents<Name extends AppEventName>(
  analytics: AnalyticsRecord,
  eventName: Name,
): AppEventParams<Name>[];
export function getTrackedEvents(analytics: AnalyticsRecord, eventName: AppEventName) {
  return analytics.events.filter(([name]) => name === eventName).map(([, params]) => params);
}
