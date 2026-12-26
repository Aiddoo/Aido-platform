import type { Provider } from "@nestjs/common";

import { SessionPushDeviceReleaserPort } from "#api/modules/notification/push-devices/notification-push-devices-queries.public";
import { StubSessionPushDeviceReleaser } from "#test/doubles/identity/stub-auth-session";

/** 알림 모듈 전체를 조립하지 않는 인증 통합 테스트용 ACL 대역. */
export const sessionPushDeviceReleaserTestProvider: Provider<SessionPushDeviceReleaserPort> = {
  provide: SessionPushDeviceReleaserPort,
  useFactory: () => new StubSessionPushDeviceReleaser(),
};
