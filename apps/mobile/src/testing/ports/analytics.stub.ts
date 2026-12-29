import type { TrackArguments } from '@src/shared/analytics/schemas/analytics-event.schema';
import type { AppAnalytics } from '@src/shared/analytics/track';
import { noop } from 'es-toolkit';

type AnalyticsEntry =
  | { kind: 'screen'; name: `/${string}` }
  | { kind: 'event'; parameters: TrackArguments };

export function createAnalyticsStub() {
  const entries: AnalyticsEntry[] = [];
  const userActions: ('clearUser' | 'resetData')[] = [];
  const adapter: AppAnalytics = {
    trackEvent: (...parameters) => {
      entries.push({ kind: 'event', parameters });
    },
    trackScreenView: (name) => {
      entries.push({ kind: 'screen', name });
    },
    setUserId: noop,
    setUserProperties: noop,
    clearUser: () => {
      userActions.push('clearUser');
    },
    resetData: () => {
      userActions.push('resetData');
    },
    getAnalyticsId: async () => null,
  };
  return {
    ...adapter,
    entries,
    userActions,
    get events() {
      return entries.flatMap((entry) => (entry.kind === 'event' ? [entry.parameters] : []));
    },
    get screenViews() {
      return entries.flatMap((entry) => (entry.kind === 'screen' ? [entry.name] : []));
    },
  };
}
