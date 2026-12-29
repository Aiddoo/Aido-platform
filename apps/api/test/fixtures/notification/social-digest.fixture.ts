import type { SocialDigestEnqueueRequest } from "#api/modules/notification/reminders/application/ports/timezone-reminder-enqueuer.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { TEST_CUID } from "#test/fixtures/identity/user-id.fixture";

export function createSocialDigestEnqueueRequestFixture(
  overrides: Partial<SocialDigestEnqueueRequest> = {},
): SocialDigestEnqueueRequest {
  return {
    notificationDate: Temporal.PlainDate.from("2026-11-10"),
    timezone: "Asia/Seoul",
    recipientUserIds: [UserId.reconstitute(TEST_CUID.USER_1)],
    ...overrides,
  };
}
