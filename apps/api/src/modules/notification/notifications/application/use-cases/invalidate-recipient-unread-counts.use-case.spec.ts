import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { PassThroughNotificationCache } from "#test/doubles/notification/pass-through-notification-cache";
import { SilentLogger } from "#test/doubles/platform/silent-logger";

import { NotificationLogEvent } from "../notifications.log-events.js";
import { InvalidateRecipientUnreadCountsUseCase } from "./invalidate-recipient-unread-counts.use-case.js";

describe("InvalidateRecipientUnreadCountsUseCase — 계정 삭제 커밋 뒤 받은 사람 캐시 정리", () => {
  it("일괄 정리가 실패해도 계정 삭제는 유지하고 사용자 ID 대신 대상 수를 기록한다", async () => {
    // Given
    const cache = new PassThroughNotificationCache();
    cache.failUnreadCountInvalidationFor.add("recipient-1");
    const logger = new SilentLogger();
    const useCase = new InvalidateRecipientUnreadCountsUseCase({ cache, logger });

    // When
    const settled = useCase.execute({
      userIds: [UserId.reconstitute("recipient-1"), UserId.reconstitute("recipient-2")],
    });

    // Then
    await expect(settled).resolves.toBeUndefined();
    expect(cache.invalidatedUnreadCountUserIds).toEqual(["recipient-1", "recipient-2"]);
    expect(logger.messages).toEqual([
      {
        event: NotificationLogEvent.NOTIFICATION_ACCOUNT_CLEANUP_CACHE_SETTLE_FAILED,
        count: 2,
        errorType: "cache-invalidation",
      },
    ]);
  });
});
