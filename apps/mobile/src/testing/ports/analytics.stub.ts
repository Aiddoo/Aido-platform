import type { TrackArguments } from '@src/shared/analytics/schemas/analytics-event.schema';
import type { AppAnalytics } from '@src/shared/analytics/track';
import { noop } from 'es-toolkit';

type AnalyticsEntry =
  | { kind: 'screen'; name: `/${string}` }
  | { kind: 'event'; parameters: TrackArguments };

type UserAction = 'clearUser' | 'resetData';

export interface AnalyticsStub extends AppAnalytics {
  readonly entries: readonly AnalyticsEntry[];
  readonly userActions: readonly UserAction[];
  readonly events: readonly TrackArguments[];
  readonly screenViews: readonly `/${string}`[];
}

export function createAnalyticsStub(): AnalyticsStub {
  const entries: AnalyticsEntry[] = [];
  const userActions: UserAction[] = [];

  // Expo의 객체 펼침 변환이 getter를 초기값으로 복사하므로 기록과 포트를 한 객체에 둔다.
  return {
    entries,
    userActions,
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
    get events() {
      return entries.flatMap((entry) => (entry.kind === 'event' ? [entry.parameters] : []));
    },
    get screenViews() {
      return entries.flatMap((entry) => (entry.kind === 'screen' ? [entry.name] : []));
    },
  };
}
