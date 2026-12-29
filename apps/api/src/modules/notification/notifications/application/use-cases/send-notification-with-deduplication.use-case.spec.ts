import { InMemoryNotificationRepository } from "#test/doubles/notification/in-memory-notification.repository";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { ImmediateUnitOfWork } from "#test/doubles/platform/immediate-unit-of-work";
import { RecordingMutationLock } from "#test/doubles/platform/recording-mutation-lock";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import {
  createInboxNotificationFixture,
  createNotificationDraftFixture,
  NOTIFICATION_FIXTURE_NOW,
  NOTIFICATION_FIXTURE_OTHER_USER_ID,
  NOTIFICATION_FIXTURE_USER_ID,
} from "#test/fixtures/notification/notification.fixture";

import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import type { InboxNotificationReadModel } from "../read-models/inbox-notification.read-model.js";
import { SendNotificationWithDeduplicationUseCase } from "./send-notification-with-deduplication.use-case.js";
import type { SendNotificationUseCase } from "./send-notification.use-case.js";

const FOLLOW_LOCK_KEY = `mutation:v1:notification:dedup:${NOTIFICATION_FIXTURE_USER_ID}:FOLLOW_NEW:friendId:friend-1`;

const followData = createNotificationDraftFixture({ type: "FOLLOW_NEW", friendId: "friend-1" });

class RecordingSendNotification implements Pick<SendNotificationUseCase, "execute"> {
  readonly sent: CreateNotificationData[] = [];

  async execute(data: CreateNotificationData): Promise<InboxNotificationReadModel | null> {
    this.sent.push(data);
    return null;
  }
}

function setup(history: readonly InboxNotificationReadModel[] = []) {
  const sendNotification = new RecordingSendNotification();
  const unitOfWork = new ImmediateUnitOfWork();
  const mutationLock = new RecordingMutationLock();
  const repository = new InMemoryNotificationRepository(history);
  const useCase = new SendNotificationWithDeduplicationUseCase({
    sendNotification,
    unitOfWork,
    mutationLock,
    notificationRepository: repository,
    notificationHistoryReader: repository,
    clock: new FixedClock(NOTIFICATION_FIXTURE_NOW),
    logger: new SilentLogger(),
  });
  return { useCase, sendNotification, unitOfWork, mutationLock };
}

describe("SendNotificationWithDeduplicationUseCase — 중복 방지 알림 발송", () => {
  it("전략 없는 타입이면 잠금 없이 바로 발송한다", async () => {
    // Given
    const { useCase, sendNotification, unitOfWork, mutationLock } = setup();
    const notice = createNotificationDraftFixture({ type: "SYSTEM_NOTICE" });

    // When
    await useCase.execute(notice);

    // Then
    expect(unitOfWork.runCount).toBe(0);
    expect(mutationLock.acquiredKeys).toEqual([]);
    expect(sendNotification.sent).toEqual([notice]);
  });

  it.each([
    { source: "할 일 콕", event: { type: "NUDGE_RECEIVED", nudgeId: 1, todoId: 3 } },
    { source: "독촉 콕", event: { type: "NUDGE_RECEIVED", nudgeId: 1, todoId: null } },
    { source: "응원", event: { type: "CHEER_RECEIVED", cheerId: 1 } },
  ] as const)(
    "[$source] 하루가 지나도 원래 수신자에게 같은 사건을 다시 보내지 않는다",
    async ({ event }) => {
      // Given
      const previous = createInboxNotificationFixture({
        ...event,
        createdAt: NOTIFICATION_FIXTURE_NOW.subtract({ hours: 25 }),
      });
      const { useCase, sendNotification } = setup([previous]);
      const replay = createNotificationDraftFixture({ ...event, title: "변경된 문구" });
      const otherRecipient = { ...replay, userId: NOTIFICATION_FIXTURE_OTHER_USER_ID };

      // When
      await useCase.execute(replay);
      await useCase.execute(otherRecipient);

      // Then
      expect(sendNotification.sent).toEqual([otherRecipient]);
    },
  );

  it("24시간 안에 같은 친구의 같은 알림이 있으면 건너뛴다", async () => {
    // Given
    const recent = createInboxNotificationFixture({
      type: "FOLLOW_NEW",
      friendId: "friend-1",
      createdAt: NOTIFICATION_FIXTURE_NOW.subtract({ hours: 23 }),
    });
    const { useCase, sendNotification } = setup([recent]);

    // When
    const result = await useCase.execute(followData);

    // Then
    expect(result).toBeNull();
    expect(sendNotification.sent).toEqual([]);
  });

  it("최근 중복이 없으면(24시간 지난 알림·다른 친구) 한 트랜잭션에서 잠금을 잡고 발송한다", async () => {
    // Given
    const stale = createInboxNotificationFixture({
      id: 1,
      type: "FOLLOW_NEW",
      friendId: "friend-1",
      createdAt: NOTIFICATION_FIXTURE_NOW.subtract({ hours: 25 }),
    });
    const otherFriend = createInboxNotificationFixture({
      id: 2,
      type: "FOLLOW_NEW",
      friendId: "friend-2",
      createdAt: NOTIFICATION_FIXTURE_NOW,
    });
    const { useCase, sendNotification, unitOfWork, mutationLock } = setup([stale, otherFriend]);

    // When
    await useCase.execute(followData);

    // Then
    expect(sendNotification.sent).toEqual([followData]);
    expect(unitOfWork.runCount).toBe(1);
    expect(mutationLock.acquiredKeys).toEqual([[FOLLOW_LOCK_KEY]]);
  });
});
