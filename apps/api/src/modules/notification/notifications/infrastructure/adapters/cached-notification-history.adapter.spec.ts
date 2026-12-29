import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { InMemoryNotificationDeduplication } from "#test/doubles/notification/in-memory-notification-deduplication";
import { InMemoryNotificationRepository } from "#test/doubles/notification/in-memory-notification.repository";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import { createInboxNotificationFixture } from "#test/fixtures/notification/notification.fixture";

import type { ListAlreadyNotifiedUserIdsQuery } from "../../application/ports/notification-history.reader.port.js";
import { CachedNotificationHistoryAdapter } from "./cached-notification-history.adapter.js";

const NOTIFICATION_DATE = Temporal.PlainDate.from("2026-03-09");

const query: ListAlreadyNotifiedUserIdsQuery = {
  userIds: [UserId.reconstitute("user-1"), UserId.reconstitute("user-2")],
  type: "FRIEND_COMPLETED",
  notificationDate: NOTIFICATION_DATE,
};

// DB에는 user-2가 이미 오늘 같은 친구의 완료 알림을 받은 기록이 있다
function setup() {
  const notificationDeduplication = new InMemoryNotificationDeduplication();
  const notificationHistory = new InMemoryNotificationRepository([
    createInboxNotificationFixture({
      userId: "user-2",
      type: "FRIEND_COMPLETED",
      friendId: "friend-1",
      notificationDate: NOTIFICATION_DATE,
    }),
  ]);
  const reader = new CachedNotificationHistoryAdapter({
    notificationDeduplication,
    databaseReader: notificationHistory,
    logger: new SilentLogger(),
  });
  return { reader, notificationDeduplication };
}

describe("CachedNotificationHistoryAdapter — 이미 알림 받은 사용자 조회", () => {
  it("친구별 조회는 종류와 날짜만 같은 캐시를 읽거나 채우지 않는다", async () => {
    // Given
    const { reader, notificationDeduplication } = setup();
    await notificationDeduplication.recordNotifiedUsers([
      {
        userId: UserId.reconstitute("user-1"),
        type: query.type,
        notificationDate: NOTIFICATION_DATE,
      },
    ]);

    // When
    const result = await reader.listAlreadyNotifiedUserIds({
      ...query,
      friendId: UserId.reconstitute("friend-1"),
    });

    // Then
    expect(result).toEqual(new Set(["user-2"]));
    await expect(
      notificationDeduplication.readKnownRecipients(query.type, NOTIFICATION_DATE, query.userIds),
    ).resolves.toEqual(new Set(["user-1"]));
  });

  it("캐시에 다른 사람만 있어도 캐시에 없는 사람은 DB로 확인해 둘을 합친다", async () => {
    // Given
    const { reader, notificationDeduplication } = setup();
    await notificationDeduplication.recordNotifiedUsers([
      {
        userId: UserId.reconstitute("user-1"),
        type: "FRIEND_COMPLETED",
        notificationDate: NOTIFICATION_DATE,
      },
    ]);

    // When
    const result = await reader.listAlreadyNotifiedUserIds(query);

    // Then
    expect(result).toEqual(new Set(["user-1", "user-2"]));
  });

  it("캐시가 비었으면 DB에서 읽고 그 결과로 캐시를 채운다", async () => {
    // Given
    const { reader, notificationDeduplication } = setup();

    // When
    const result = await reader.listAlreadyNotifiedUserIds(query);

    // Then
    expect(result).toEqual(new Set(["user-2"]));
    await expect(
      notificationDeduplication.readKnownRecipients(
        "FRIEND_COMPLETED",
        NOTIFICATION_DATE,
        query.userIds,
      ),
    ).resolves.toEqual(new Set(["user-2"]));
  });
});
