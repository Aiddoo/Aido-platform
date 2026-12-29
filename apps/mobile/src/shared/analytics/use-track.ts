import { useAnalytics, useFeatureAttribution, useLogger } from '@src/shared/di/shared-di-context';

import { trackAttributedFeatureSuccess } from './feature-attribution';
import type { FeatureKey } from './feature-key';
import type { AppAnalytics } from './track';

interface TrackActions extends Pick<AppAnalytics, 'trackEvent' | 'clearUser' | 'resetData'> {
  trackAttributedFeatureSuccess: (success: { accountId: string; feature: FeatureKey }) => void;
}

export function useTrack(): TrackActions {
  const analytics = useAnalytics();
  const attribution = useFeatureAttribution();
  const logger = useLogger();

  return {
    trackEvent: analytics.trackEvent,
    trackAttributedFeatureSuccess: (success) =>
      trackAttributedFeatureSuccess({ analytics, attribution, logger }, success),
    clearUser: analytics.clearUser,
    resetData: analytics.resetData,
  };
}
