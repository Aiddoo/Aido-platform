import type { AppAnalytics } from '@src/shared/analytics/track';

export function createConsoleAnalytics(): AppAnalytics {
  return {
    trackEvent: (...[eventName]) => {
      console.info('[Analytics] trackEvent:', eventName);
    },
    trackScreenView: () => {
      console.info('[Analytics] trackScreenView');
    },
    setUserId: () => {
      console.info('[Analytics] setUserId');
    },
    setUserProperties: () => {
      console.info('[Analytics] setUserProperties');
    },
    clearUser: () => {
      console.info('[Analytics] clearUser');
    },
    resetData: () => {
      console.info('[Analytics] resetData');
    },
    getAnalyticsId: () => Promise.resolve(null),
  };
}
