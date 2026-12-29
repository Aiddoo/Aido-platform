import type { UserPropertyMap } from '@src/core/observability/telemetry-keys';

type EventArguments =
  | [eventName: string]
  | [eventName: string, params: Record<string, string | number | boolean>];

export interface Analytics<Args extends EventArguments> {
  trackEvent(...args: Args): void;
  trackScreenView(screenName: `/${string}`): void;
  setUserId(userId: string | null): void;
  setUserProperties(properties: UserPropertyMap): void;
  /** 로그아웃: 사용자 id와 모든 사용자 속성을 지워 다음 계정에 남지 않게 한다 */
  clearUser(): void;
  resetData(): void;
  getAnalyticsId(): Promise<string | null>;
}
