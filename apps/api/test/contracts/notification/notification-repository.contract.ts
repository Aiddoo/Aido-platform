import { DuplicateNotificationError } from "#api/modules/notification/notifications/application/notifications.errors";
import type { NotificationHistoryReaderPort } from "#api/modules/notification/notifications/application/ports/notification-history.reader.port";
import type { NotificationInboxReaderPort } from "#api/modules/notification/notifications/application/ports/notification-inbox.reader.port";
import { type NotificationRepositoryPort } from "#api/modules/notification/notifications/application/ports/notification.repository.port";
import type { UnreadNotificationCountReaderPort } from "#api/modules/notification/notifications/application/ports/unread-notification-count.reader.port";
import type {
  InboxNotificationReadModel,
  NotificationSenderReadModel,
} from "#api/modules/notification/notifications/application/read-models/inbox-notification.read-model";
import { NotificationId } from "#api/modules/notification/notifications/domain/notification-id.vo";
import { SentCheerId } from "#api/modules/notification/notifications/domain/sent-cheer-id.vo";
import { SentNudgeId } from "#api/modules/notification/notifications/domain/sent-nudge-id.vo";
import type { CreateNotificationData } from "#api/modules/notification/shared/domain/notification-draft.constants";
import { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  createNotificationDraftFixture,
  NOTIFICATION_FIXTURE_ACTOR_ID,
  NOTIFICATION_FIXTURE_NOW,
  NOTIFICATION_FIXTURE_OTHER_USER_ID,
  NOTIFICATION_FIXTURE_USER_ID,
} from "#test/fixtures/notification/notification.fixture";

export interface NotificationStoreSubject {
  readonly repository: NotificationRepositoryPort;
  readonly inboxReader: NotificationInboxReaderPort;
  readonly historyReader: NotificationHistoryReaderPort;
  readonly unreadCountReader: UnreadNotificationCountReaderPort;
  // NOTIFICATION_FIXTURE_ACTOR_ID 사용자가 화면에 보이는 모습
  readonly actor: NotificationSenderReadModel;
}

const USER_ID = NOTIFICATION_FIXTURE_USER_ID;
const OTHER_USER_ID = NOTIFICATION_FIXTURE_OTHER_USER_ID;
const LATER = NOTIFICATION_FIXTURE_NOW.add({ minutes: 1 });

async function create(
  repository: NotificationRepositoryPort,
  overrides: Partial<CreateNotificationData> = {},
): Promise<InboxNotificationReadModel> {
  return repository.createNotification(createNotificationDraftFixture(overrides));
}

function idsOf(rows: readonly InboxNotificationReadModel[]): number[] {
  return rows.map((row) => row.id);
}

export function describeNotificationRepositoryContract(
  createSubject: () => Promise<NotificationStoreSubject>,
): void {
  describe("알림 저장소 계약", () => {
    it("같은 번호라도 콕의 출처·답장·응원과 수신자를 구분해 수신 이력을 찾는다", async () => {
      // Given
      const { repository } = await createSubject();
      await create(repository, { type: "NUDGE_RECEIVED", nudgeId: 7, todoId: 42 });
      await create(repository, { type: "NUDGE_REPLIED", nudgeId: 7 });
      await create(repository, { type: "CHEER_RECEIVED", cheerId: 7, userId: OTHER_USER_ID });
      const recipient = UserId.reconstitute(USER_ID);
      const other = UserId.reconstitute(OTHER_USER_ID);
      const nudgeId = SentNudgeId.reconstitute(7);
      const todo = { source: "todo-nudge", id: nudgeId } as const;
      const reminder = { source: "reminder-nudge", id: nudgeId } as const;
      const cheer = { source: "cheer", id: SentCheerId.reconstitute(7) } as const;

      // When
      const received = {
        todo: await repository.existsForSocialEvent(recipient, todo),
        reminder: await repository.existsForSocialEvent(recipient, reminder),
        cheer: await repository.existsForSocialEvent(recipient, cheer),
        otherTodo: await repository.existsForSocialEvent(other, todo),
        otherCheer: await repository.existsForSocialEvent(other, cheer),
      };

      // Then
      expect(received).toEqual({
        todo: true,
        reminder: false,
        cheer: false,
        otherTodo: false,
        otherCheer: true,
      });
    });

    describe("생성", () => {
      it("하나를 만들면 기본값(읽지 않음·DEEP_LINK·TRANSACTIONAL)과 카피 키·재료를 그대로 저장한다", async () => {
        // Given
        const { repository } = await createSubject();

        // When
        const created = await create(repository, {
          type: "CHEER_RECEIVED",
          friendId: NOTIFICATION_FIXTURE_ACTOR_ID,
          cheerId: 7,
          copyKey: "social.cheerReceived",
          copyFacts: { friendName: "민지" },
          metadata: { message: "파이팅" },
        });
        const found = await repository.findById(NotificationId.reconstitute(created.id));

        // Then
        expect(created).toMatchObject({
          userId: USER_ID,
          type: "CHEER_RECEIVED",
          isRead: false,
          readAt: null,
          openedAt: null,
          friendId: NOTIFICATION_FIXTURE_ACTOR_ID,
          cheerId: 7,
          copyKey: "social.cheerReceived",
          copyFacts: { friendName: "민지" },
          metadata: { message: "파이팅" },
          actionType: "DEEP_LINK",
          actionUrl: null,
          purpose: "TRANSACTIONAL",
        });
        expect(found?.toPrimitives()).toMatchObject({
          id: created.id,
          userId: USER_ID,
          copyKey: "social.cheerReceived",
          copyFacts: { friendName: "민지" },
          isRead: false,
        });
      });

      it("카피 키가 없으면 null로 저장하고 action·purpose는 받은 값을 쓴다", async () => {
        // Given
        const { repository } = await createSubject();

        // When
        const created = await create(repository, {
          type: "SYSTEM_NOTICE",
          action: { type: "WEBVIEW", url: "https://aido.kr/terms" },
          purpose: "ENGAGEMENT",
        });

        // Then
        expect(created).toMatchObject({
          copyKey: null,
          copyFacts: null,
          actionType: "WEBVIEW",
          actionUrl: "https://aido.kr/terms",
          purpose: "ENGAGEMENT",
        });
      });

      it("여러 개를 만들면 입력 순서대로 돌려주고 각자의 카피 키·재료를 남긴다", async () => {
        // Given
        const { repository } = await createSubject();

        // When
        const created = await repository.createManyNotificationsAndReturn([
          createNotificationDraftFixture({ title: "첫째", copyKey: "first", copyFacts: { n: 1 } }),
          createNotificationDraftFixture({ userId: OTHER_USER_ID, title: "둘째" }),
          createNotificationDraftFixture({ title: "셋째", copyKey: "third", copyFacts: { n: 3 } }),
        ]);

        // Then
        expect(
          created.map(({ userId, title, copyKey, copyFacts }) => ({
            userId,
            title,
            copyKey,
            copyFacts,
          })),
        ).toEqual([
          { userId: USER_ID, title: "첫째", copyKey: "first", copyFacts: { n: 1 } },
          { userId: OTHER_USER_ID, title: "둘째", copyKey: null, copyFacts: null },
          { userId: USER_ID, title: "셋째", copyKey: "third", copyFacts: { n: 3 } },
        ]);
        expect(new Set(idsOf(created)).size).toBe(3);
      });

      it("빈 목록으로 여러 개를 만들면 아무것도 저장하지 않는다", async () => {
        // Given
        const { repository, inboxReader } = await createSubject();

        // When
        const created = await repository.createManyNotificationsAndReturn([]);

        // Then
        expect(created).toEqual([]);
        expect(await inboxReader.countUnread(UserId.reconstitute(USER_ID))).toBe(0);
      });

      it("같은 할 일 리마인더 회차는 하나만 저장한다: 단건은 중복 오류, 여러 건은 겹친 행만 건너뛴다", async () => {
        // Given
        const { repository } = await createSubject();
        const reminder = createNotificationDraftFixture({
          type: "TODO_REMINDER",
          todoId: 11,
          metadata: { stage: "AT_TIME" },
          reminderOccurrenceKey: "2026-11-10T0900",
        });
        await repository.createNotification(reminder);

        // When
        const single = await repository.createNotification(reminder).catch((error) => error);
        const many = await repository.createManyNotificationsAndReturn([
          reminder,
          { ...reminder, reminderOccurrenceKey: "2026-11-11T0900" },
        ]);

        // Then
        expect(single).toBeInstanceOf(DuplicateNotificationError);
        expect(many.map((row) => row.todoId)).toEqual([11]);
      });
    });

    it("없는 알림은 찾지 못한다", async () => {
      // Given
      const { repository } = await createSubject();

      // When
      const found = await repository.findById(NotificationId.reconstitute(999_999));

      // Then
      expect(found).toBeNull();
    });

    describe("읽음", () => {
      it("읽지 않은 알림만 읽음으로 바꾸고, 이미 읽은 행에는 false를 주며 처음 읽은 시각을 지킨다", async () => {
        // Given
        const { repository } = await createSubject();
        const created = await create(repository);
        const id = NotificationId.reconstitute(created.id);
        const first = await repository.findById(id);
        const stale = await repository.findById(id);
        first?.markRead(UserId.reconstitute(USER_ID), NOTIFICATION_FIXTURE_NOW);
        stale?.markRead(UserId.reconstitute(USER_ID), LATER);

        // When
        const results = [
          first == null ? null : await repository.save(first),
          stale == null ? null : await repository.save(stale),
        ];

        // Then
        const saved = (await repository.findById(id))?.toPrimitives();
        expect(results).toEqual([true, false]);
        expect(saved?.isRead).toBe(true);
        expect(saved?.readAt?.equals(NOTIFICATION_FIXTURE_NOW)).toBe(true);
      });

      it("전체 읽음은 그 사용자의 읽지 않은 알림만, 타입을 주면 그 타입만 바꾸고 바꾼 수를 준다", async () => {
        // Given
        const { repository, inboxReader } = await createSubject();
        await create(repository, { type: "FOLLOW_NEW" });
        await create(repository, { type: "CHEER_RECEIVED" });
        await create(repository, { type: "CHEER_RECEIVED" });
        await create(repository, { userId: OTHER_USER_ID, type: "CHEER_RECEIVED" });

        // When
        const typed = await repository.markAllAsRead(
          UserId.reconstitute(USER_ID),
          ["CHEER_RECEIVED"],
          NOTIFICATION_FIXTURE_NOW,
        );
        const unreadAfterTyped = await inboxReader.countUnread(UserId.reconstitute(USER_ID));
        const rest = await repository.markAllAsRead(UserId.reconstitute(USER_ID), undefined, LATER);
        const again = await repository.markAllAsRead(
          UserId.reconstitute(USER_ID),
          undefined,
          LATER,
        );

        // Then
        expect([typed.count, unreadAfterTyped, rest.count, again.count]).toEqual([2, 1, 1, 0]);
        expect(await inboxReader.countUnread(UserId.reconstitute(USER_ID))).toBe(0);
        expect(await inboxReader.countUnread(UserId.reconstitute(OTHER_USER_ID))).toBe(1);
      });

      it("여러 사람의 안 읽은 수를 한 번에 세고 안 읽은 알림이 없는 사람은 뺀다", async () => {
        // Given
        const { repository, unreadCountReader } = await createSubject();
        await create(repository);
        await create(repository);
        await create(repository, { userId: OTHER_USER_ID });
        await repository.markAllAsRead(
          UserId.reconstitute(OTHER_USER_ID),
          undefined,
          NOTIFICATION_FIXTURE_NOW,
        );

        // When
        const counts = await unreadCountReader.countUnreadByUsers([
          UserId.reconstitute(USER_ID),
          UserId.reconstitute(OTHER_USER_ID),
        ]);

        // Then
        expect([...counts]).toEqual([[USER_ID, 2]]);
      });

      it("종류를 주면 그 종류의 안 읽은 알림만 사람마다 센다", async () => {
        // Given
        const { repository, unreadCountReader } = await createSubject();
        await create(repository, { type: "CHEER_RECEIVED" });
        await create(repository, { type: "VOICE_NOTE_DIGEST_READY" });
        await create(repository, { userId: OTHER_USER_ID, type: "VOICE_NOTE_DIGEST_READY" });

        // When
        const counts = await unreadCountReader.countUnreadByUsers(
          [UserId.reconstitute(USER_ID), UserId.reconstitute(OTHER_USER_ID)],
          ["CHEER_RECEIVED"],
        );

        // Then
        expect([...counts]).toEqual([[USER_ID, 1]]);
      });

      it("전체 읽음은 바꾼 행의 읽은 시각을 now로 남긴다", async () => {
        // Given
        const { repository } = await createSubject();
        const created = await create(repository);

        // When
        await repository.markAllAsRead(
          UserId.reconstitute(USER_ID),
          undefined,
          NOTIFICATION_FIXTURE_NOW,
        );

        // Then
        const saved = await repository.findById(NotificationId.reconstitute(created.id));
        expect(saved?.readAt?.equals(NOTIFICATION_FIXTURE_NOW)).toBe(true);
      });
    });

    describe("열기", () => {
      it("이미 읽은 행에도 열린 시각을 남기고, 먼저 열린 행에는 false를 주며 처음 시각을 지킨다", async () => {
        // Given
        const { repository } = await createSubject();
        const created = await create(repository);
        const id = NotificationId.reconstitute(created.id);
        const read = await repository.findById(id);
        read?.markRead(UserId.reconstitute(USER_ID), NOTIFICATION_FIXTURE_NOW);
        if (read != null) {
          await repository.save(read);
        }
        const first = await repository.findByIdForUpdate(id);
        const stale = await repository.findByIdForUpdate(id);
        first?.open(LATER);
        stale?.open(LATER.add({ minutes: 1 }));

        // When
        const results = [
          first == null ? null : await repository.save(first),
          stale == null ? null : await repository.save(stale),
        ];

        // Then
        const saved = (await repository.findById(id))?.toPrimitives();
        expect(results).toEqual([true, false]);
        expect(saved?.isRead).toBe(true);
        expect(saved?.readAt?.equals(NOTIFICATION_FIXTURE_NOW)).toBe(true);
        expect(saved?.openedAt?.equals(LATER)).toBe(true);
      });

      it("없는 알림은 잠그고 읽어도 null이다", async () => {
        // Given
        const { repository } = await createSubject();

        // When
        const found = await repository.findByIdForUpdate(NotificationId.reconstitute(999_999));

        // Then
        expect(found).toBeNull();
      });
    });

    it("행위자 알림 삭제는 friendId나 metadata.senderId가 그 행위자인 알림만 지우고 받은 사용자를 한 번씩 준다", async () => {
      // Given
      const { repository, inboxReader } = await createSubject();
      await create(repository, { friendId: NOTIFICATION_FIXTURE_ACTOR_ID });
      await create(repository, { metadata: { senderId: NOTIFICATION_FIXTURE_ACTOR_ID } });
      await create(repository, {
        userId: OTHER_USER_ID,
        friendId: NOTIFICATION_FIXTURE_ACTOR_ID,
      });
      const kept = await create(repository, { friendId: OTHER_USER_ID });

      // When
      const result = await repository.deleteNotificationsByActorId(
        UserId.reconstitute(NOTIFICATION_FIXTURE_ACTOR_ID),
      );
      const none = await repository.deleteNotificationsByActorId(
        UserId.reconstitute(NOTIFICATION_FIXTURE_ACTOR_ID),
      );

      // Then
      expect(result.count).toBe(3);
      expect(result.affectedUserIds.map((userId) => userId.value).toSorted()).toEqual(
        [USER_ID, OTHER_USER_ID].toSorted(),
      );
      expect(none).toEqual({ count: 0, affectedUserIds: [] });
      const remaining = await inboxReader.listByUser({
        userId: UserId.reconstitute(USER_ID),
        afterNotificationId: null,
        limit: 10,
        unreadOnly: false,
        types: undefined,
      });
      expect(idsOf(remaining)).toEqual([kept.id]);
    });

    it("보관 기간 정리는 기준 시각 전 알림을 만든 순서로 limit개 지우고 마일스톤 알림은 남긴다", async () => {
      // Given
      const { repository, historyReader } = await createSubject();
      const first = await create(repository, { title: "첫째" });
      await create(repository, { type: "WEEKLY_ACHIEVEMENT", metadata: { milestone: "STREAK_3" } });
      await create(repository, { title: "둘째" });
      const farFuture = Temporal.Instant.from("2999-01-01T00:00:00Z");

      // When
      const firstBatch = await repository.deleteCreatedBefore({
        createdBefore: farFuture,
        createdFrom: null,
        limit: 1,
      });
      const rest = await repository.deleteCreatedBefore({
        createdBefore: farFuture,
        createdFrom: firstBatch.lastCreatedAt,
        limit: 10,
      });
      const untouched = await repository.deleteCreatedBefore({
        createdBefore: Temporal.Instant.from("2000-01-01T00:00:00Z"),
        createdFrom: null,
        limit: 10,
      });

      // Then
      expect(firstBatch).toEqual({
        deletedCount: 1,
        lastCreatedAt: first.createdAt,
        unreadOwnerIds: [UserId.reconstitute(USER_ID)],
      });
      expect(rest.deletedCount).toBe(1);
      expect(untouched).toEqual({ deletedCount: 0, lastCreatedAt: null, unreadOwnerIds: [] });
      expect(
        await historyReader.hasMilestoneNotification(UserId.reconstitute(USER_ID), "STREAK_3"),
      ).toBe(true);
    });

    it("보관 기간 정리는 안 읽은 알림이 지워진 사람만 한 번씩 돌려준다", async () => {
      // Given
      const { repository } = await createSubject();
      await create(repository, { title: "안 읽음 1" });
      await create(repository, { title: "안 읽음 2" });
      await create(repository, { userId: OTHER_USER_ID, title: "읽음" });
      await repository.markAllAsRead(
        UserId.reconstitute(OTHER_USER_ID),
        undefined,
        Temporal.Instant.from("2026-11-18T00:00:00Z"),
      );

      // When
      const batch = await repository.deleteCreatedBefore({
        createdBefore: Temporal.Instant.from("2999-01-01T00:00:00Z"),
        createdFrom: null,
        limit: 10,
      });

      // Then
      expect(batch.deletedCount).toBe(3);
      expect(batch.unreadOwnerIds).toEqual([UserId.reconstitute(USER_ID)]);
    });

    describe("알림함 조회", () => {
      it("최신순(createdAt·id 내림차순)으로 나열하고 after 알림 뒤부터 이어 준다", async () => {
        // Given
        const { repository, inboxReader } = await createSubject();
        const created = [];
        for (const title of ["1", "2", "3", "4"]) {
          created.push(await create(repository, { title }));
        }
        await create(repository, { userId: OTHER_USER_ID });
        const [oldest, second, third, newest] = idsOf(created);
        const query = {
          userId: UserId.reconstitute(USER_ID),
          unreadOnly: false,
          types: undefined,
        };

        // When
        const firstPage = await inboxReader.listByUser({
          ...query,
          afterNotificationId: null,
          limit: 2,
        });
        const nextPage = await inboxReader.listByUser({
          ...query,
          afterNotificationId:
            firstPage.map(({ id }) => NotificationId.reconstitute(id)).at(-1) ?? null,
          limit: 5,
        });

        // Then
        expect(idsOf(firstPage)).toEqual([newest, third]);
        expect(idsOf(nextPage)).toEqual([second, oldest]);
      });

      it("친구가 보낸 알림에만 보낸 친구를 붙인다", async () => {
        // Given
        const { repository, inboxReader, actor } = await createSubject();
        const friendId = NOTIFICATION_FIXTURE_ACTOR_ID;
        await create(repository, { type: "NUDGE_RECEIVED", friendId });
        await create(repository, { type: "TODO_SHARED", metadata: { senderId: friendId } });
        await create(repository, { type: "NUDGE_SUGGEST", friendId });
        await create(repository, { type: "SYSTEM_NOTICE" });
        await create(repository, { type: "TODO_SHARED", metadata: { senderId: "withdrawn-user" } });

        // When
        const page = await inboxReader.listByUser({
          userId: UserId.reconstitute(USER_ID),
          afterNotificationId: null,
          limit: 10,
          unreadOnly: false,
          types: undefined,
        });

        // Then
        expect(page.toReversed().map(({ type, sender }) => ({ type, sender }))).toEqual([
          { type: "NUDGE_RECEIVED", sender: actor },
          { type: "TODO_SHARED", sender: actor },
          { type: "NUDGE_SUGGEST", sender: null },
          { type: "SYSTEM_NOTICE", sender: null },
          { type: "TODO_SHARED", sender: null },
        ]);
      });

      it("after 알림이 없거나 남의 것이면 빈 목록이다", async () => {
        // Given
        const { repository, inboxReader } = await createSubject();
        await create(repository);
        const foreign = await create(repository, { userId: OTHER_USER_ID });
        const query = {
          userId: UserId.reconstitute(USER_ID),
          limit: 5,
          unreadOnly: false,
          types: undefined,
        };

        // When
        const afterMissing = await inboxReader.listByUser({
          ...query,
          afterNotificationId: NotificationId.reconstitute(999_999),
        });
        const afterForeign = await inboxReader.listByUser({
          ...query,
          afterNotificationId: NotificationId.reconstitute(foreign.id),
        });

        // Then
        expect(afterMissing).toEqual([]);
        expect(afterForeign).toEqual([]);
      });

      it("읽지 않음·타입 조건을 함께 걸고 미읽음 수도 같은 타입 조건으로 센다", async () => {
        // Given
        const { repository, inboxReader } = await createSubject();
        const unreadCheer = await create(repository, { type: "CHEER_RECEIVED" });
        const readCheer = await create(repository, { type: "CHEER_RECEIVED" });
        await create(repository, { type: "FOLLOW_NEW" });
        const read = await repository.findById(NotificationId.reconstitute(readCheer.id));
        read?.markRead(UserId.reconstitute(USER_ID), NOTIFICATION_FIXTURE_NOW);
        if (read != null) {
          await repository.save(read);
        }

        // When
        const page = await inboxReader.listByUser({
          userId: UserId.reconstitute(USER_ID),
          afterNotificationId: null,
          limit: 10,
          unreadOnly: true,
          types: ["CHEER_RECEIVED"],
        });
        const counts = [
          await inboxReader.countUnread(UserId.reconstitute(USER_ID)),
          await inboxReader.countUnread(UserId.reconstitute(USER_ID), ["CHEER_RECEIVED"]),
          await inboxReader.countUnread(UserId.reconstitute(USER_ID), ["NUDGE_RECEIVED"]),
        ];

        // Then
        expect(idsOf(page)).toEqual([unreadCheer.id]);
        expect(counts).toEqual([2, 1, 0]);
      });
    });

    describe("발송 이력", () => {
      it("최근 알림은 사용자·타입·기준 시각과 준 대상 ID가 모두 맞을 때만 있다", async () => {
        // Given
        const { repository, historyReader } = await createSubject();
        await create(repository, {
          type: "NUDGE_RECEIVED",
          friendId: NOTIFICATION_FIXTURE_ACTOR_ID,
          todoId: 3,
          nudgeId: 9,
        });
        const base = {
          userId: UserId.reconstitute(USER_ID),
          type: "NUDGE_RECEIVED",
          since: Temporal.Instant.from("2000-01-01T00:00:00Z"),
        } as const;

        // When
        const results = [
          await historyReader.existsRecentNotification(base),
          await historyReader.existsRecentNotification({
            ...base,
            friendId: UserId.reconstitute(NOTIFICATION_FIXTURE_ACTOR_ID),
            todoId: TodoId.reconstitute(3),
          }),
          await historyReader.existsRecentNotification({ ...base, todoId: TodoId.reconstitute(4) }),
          await historyReader.existsRecentNotification({ ...base, type: "CHEER_RECEIVED" }),
          await historyReader.existsRecentNotification({
            ...base,
            userId: UserId.reconstitute(OTHER_USER_ID),
          }),
          await historyReader.existsRecentNotification({
            ...base,
            since: Temporal.Instant.from("2999-01-01T00:00:00Z"),
          }),
        ];

        // Then
        expect(results).toEqual([true, true, false, false, false, false]);
      });

      it("이미 알린 사용자는 같은 타입·알림 날짜·친구의 알림을 가진 사용자만이다", async () => {
        // Given
        const { repository, historyReader } = await createSubject();
        const notificationDate = Temporal.PlainDate.from("2026-03-09");
        await create(repository, {
          type: "FRIEND_COMPLETED",
          friendId: NOTIFICATION_FIXTURE_ACTOR_ID,
          notificationDate,
        });
        await create(repository, {
          userId: OTHER_USER_ID,
          type: "FRIEND_COMPLETED",
          friendId: NOTIFICATION_FIXTURE_ACTOR_ID,
          notificationDate: Temporal.PlainDate.from("2026-03-08"),
        });

        // When
        const notified = await historyReader.listAlreadyNotifiedUserIds({
          userIds: [UserId.reconstitute(USER_ID), UserId.reconstitute(OTHER_USER_ID)],
          type: "FRIEND_COMPLETED",
          notificationDate,
          friendId: UserId.reconstitute(NOTIFICATION_FIXTURE_ACTOR_ID),
        });
        const otherFriend = await historyReader.listAlreadyNotifiedUserIds({
          userIds: [UserId.reconstitute(USER_ID), UserId.reconstitute(OTHER_USER_ID)],
          type: "FRIEND_COMPLETED",
          notificationDate,
          friendId: UserId.reconstitute(OTHER_USER_ID),
        });

        // Then
        expect([...notified]).toEqual([USER_ID]);
        expect(otherFriend.size).toBe(0);
      });

      it("문구로 찾는 이력은 종류·문구 키 앞부분·알림 날짜가 모두 맞는 사용자만 한 번씩이다", async () => {
        // Given
        const { repository, historyReader } = await createSubject();
        const since = Temporal.PlainDate.from("2026-03-09");
        const sent = [
          { copyKey: "scheduler.EVENING_STREAK.default", notificationDate: since },
          { copyKey: "scheduler.EVENING_STREAK_7.default", notificationDate: since },
        ];
        for (const overrides of sent) {
          await create(repository, { type: "EVENING_REMINDER", ...overrides });
        }
        const others = [
          {
            copyKey: "scheduler.EVENING_STREAK.default",
            notificationDate: since.subtract({ days: 1 }),
          },
          { copyKey: "scheduler.EVENINGXSTREAK.default", notificationDate: since },
          { notificationDate: since },
        ];
        for (const overrides of others) {
          await create(repository, {
            userId: OTHER_USER_ID,
            type: "EVENING_REMINDER",
            ...overrides,
          });
        }
        await create(repository, {
          userId: OTHER_USER_ID,
          type: "STREAK_AT_RISK",
          copyKey: "scheduler.EVENING_STREAK.default",
          notificationDate: since,
        });

        // When
        const notified = await historyReader.listUserIdsNotifiedWithCopy({
          userIds: [UserId.reconstitute(USER_ID), UserId.reconstitute(OTHER_USER_ID)],
          types: ["EVENING_REMINDER"],
          copyKeyPrefixes: ["scheduler.EVENING_STREAK", "scheduler.EVENING_NONE"],
          since,
        });

        // Then
        expect([...notified]).toEqual([USER_ID]);
      });

      it("재방문 단계는 사용자마다 자기 기준 시각 뒤에 만든 WINBACK 행의 metadata.stage만이다", async () => {
        // Given
        const { repository, historyReader } = await createSubject();
        await create(repository, { type: "WINBACK", metadata: { stage: "day3" } });
        await create(repository, { type: "WINBACK", metadata: { stage: "day7" } });
        await create(repository, { type: "LUNCH_NUDGE", metadata: { stage: "day14" } });
        await create(repository, {
          userId: OTHER_USER_ID,
          type: "WINBACK",
          metadata: { stage: "day3" },
        });

        // When
        const stages = await historyReader.listWinbackStagesSince({
          recipients: [
            {
              userId: UserId.reconstitute(USER_ID),
              since: Temporal.Instant.from("2000-01-01T00:00:00Z"),
            },
            {
              userId: UserId.reconstitute(OTHER_USER_ID),
              since: Temporal.Instant.from("2999-01-01T00:00:00Z"),
            },
          ],
        });
        const none = await historyReader.listWinbackStagesSince({ recipients: [] });

        // Then
        expect(
          [...stages.entries()].map(([userId, values]) => [userId, [...values].toSorted()]),
        ).toEqual([[USER_ID, ["day3", "day7"]]]);
        expect(none.size).toBe(0);
      });

      it("콕 제안 친구는 알림 날짜가 [start, end)인 그 사용자의 NUDGE_SUGGEST 행의 친구다", async () => {
        // Given
        const { repository, historyReader } = await createSubject();
        await create(repository, {
          type: "NUDGE_SUGGEST",
          friendId: NOTIFICATION_FIXTURE_ACTOR_ID,
          notificationDate: Temporal.PlainDate.from("2026-03-02"),
        });
        await create(repository, {
          type: "NUDGE_SUGGEST",
          friendId: OTHER_USER_ID,
          notificationDate: Temporal.PlainDate.from("2026-03-09"),
        });
        await create(repository, {
          type: "FRIEND_COMPLETED",
          friendId: OTHER_USER_ID,
          notificationDate: Temporal.PlainDate.from("2026-03-03"),
        });

        // When
        const friends = await historyReader.listNudgeSuggestedFriends({
          userIds: [UserId.reconstitute(USER_ID), UserId.reconstitute(OTHER_USER_ID)],
          start: Temporal.PlainDate.from("2026-03-02"),
          end: Temporal.PlainDate.from("2026-03-09"),
        });

        // Then
        expect([...friends.entries()].map(([userId, values]) => [userId, [...values]])).toEqual([
          [USER_ID, [NOTIFICATION_FIXTURE_ACTOR_ID]],
        ]);
      });

      it("마일스톤 알림은 metadata.milestone이 같은 그 사용자의 마일스톤 종류 알림이 있을 때만 있다", async () => {
        // Given
        const { repository, historyReader } = await createSubject();
        await create(repository, {
          type: "WEEKLY_ACHIEVEMENT",
          metadata: { milestone: "STREAK_3" },
        });
        await create(repository, { type: "DAILY_COMPLETE", metadata: { milestone: "COUNT_50" } });

        // When
        const results = [
          await historyReader.hasMilestoneNotification(UserId.reconstitute(USER_ID), "STREAK_3"),
          await historyReader.hasMilestoneNotification(UserId.reconstitute(USER_ID), "COUNT_10"),
          await historyReader.hasMilestoneNotification(UserId.reconstitute(USER_ID), "COUNT_50"),
          await historyReader.hasMilestoneNotification(
            UserId.reconstitute(OTHER_USER_ID),
            "STREAK_3",
          ),
        ];

        // Then
        expect(results).toEqual([true, false, false, false]);
      });
    });
  });
}
