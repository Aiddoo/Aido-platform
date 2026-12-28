import {
  notificationInboxResponseSchema,
  notificationListResponseSchema,
} from "@aido/api/contracts/notification/v1";
import {
  createNudgeResponseSchema,
  nudgeInteractionResponseSchema,
  nudgeInteractionsResponseSchema,
  nudgeThanksPreviewResponseSchema,
  receivedNudgesResponseSchema,
  sendNudgeThanksResponseSchema,
} from "@aido/api/contracts/nudge/v1";
import { createTodoResponseSchema } from "@aido/api/contracts/todo/v1";
import { ErrorCode } from "@aido/api/errors";
import { type NudgeReplyKind } from "@aido/api/vocabulary";
import { and, count, eq, isNotNull, type SQL } from "drizzle-orm";
import request from "supertest";

import { NOTIFICATION_COPY_REVISION } from "#api/modules/notification/notifications/application/messages/notification-copy-revision.messages";
import { NudgeInteractionConfigPort } from "#api/modules/social/nudges/application/ports/nudge-interaction-config.port";
import { NudgeNotifierPort } from "#api/modules/social/nudges/application/ports/nudge-notifier.port";
import {
  notification,
  nudge as nudgeTable,
  user as userTable,
} from "#api/platform/database/schema/index";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import type { VerifiedUser } from "#test/e2e/helpers/e2e-helpers";

describe("콕 답장·감사 E2E (실제 DB)", () => {
  let testContext: E2eTestContext;
  const interactionConfig = { isEnabled: true };

  beforeAll(async () => {
    testContext = await createE2eApp({
      customizeBuilder: (builder) =>
        builder.overrideProvider(NudgeInteractionConfigPort).useValue(interactionConfig),
    });
  }, 60_000);

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  beforeEach(async () => {
    await testContext.reset();
  });

  async function countNotifications(condition: SQL | undefined): Promise<number> {
    const [row] = await testContext.testDatabase
      .getClient()
      .select({ count: count() })
      .from(notification)
      .where(condition);
    return row?.count ?? 0;
  }

  async function countThankedNudges(condition?: SQL): Promise<number> {
    const [row] = await testContext.testDatabase
      .getClient()
      .select({ count: count() })
      .from(nudgeTable)
      .where(and(isNotNull(nudgeTable.thankedAt), condition));
    return row?.count ?? 0;
  }

  async function createNudgeRow(senderId: string, receiverId: string, todoId: number) {
    const [created] = await testContext.testDatabase
      .getClient()
      .insert(nudgeTable)
      .values({ senderId, receiverId, todoId })
      .returning();
    if (created === undefined) {
      throw new Error("콕이 생성되지 않았습니다.");
    }
    return created;
  }

  async function createTodo(owner: VerifiedUser) {
    const categoryId = await testContext.helpers.getDefaultCategoryId(owner.accessToken);
    const start = new Date();
    start.setUTCDate(start.getUTCDate() - 1);
    const end = new Date();
    end.setUTCDate(end.getUTCDate() + 1);
    const response = await request(testContext.app.getHttpServer())
      .post("/v1/todos")
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({
        title: "산책 다녀오기",
        categoryId,
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
      })
      .expect(201);
    return createTodoResponseSchema.parse(response.body.data).todo;
  }

  async function sendNudge(sender: VerifiedUser, receiver: VerifiedUser, todoId: number) {
    const response = await request(testContext.app.getHttpServer())
      .post("/v1/nudges")
      .set("Authorization", `Bearer ${sender.accessToken}`)
      .send({ receiverId: receiver.userId, todoId })
      .expect(201);
    return createNudgeResponseSchema.parse(response.body.data).nudge;
  }

  async function unreadCount(receiver: VerifiedUser) {
    const response = await request(testContext.app.getHttpServer())
      .get("/v1/nudges/received")
      .set("Authorization", `Bearer ${receiver.accessToken}`)
      .expect(200);
    return receivedNudgesResponseSchema.parse(response.body.data).unreadCount;
  }

  function reply(receiver: VerifiedUser, nudgeId: number, replyKind: NudgeReplyKind) {
    return request(testContext.app.getHttpServer())
      .put(`/v1/nudges/${nudgeId}/reply`)
      .set("Authorization", `Bearer ${receiver.accessToken}`)
      .send({ replyKind });
  }

  function sendThanks(receiver: VerifiedUser, todoId: number, throughNudgeId: number) {
    return request(testContext.app.getHttpServer())
      .put(`/v1/nudges/todos/${todoId}/thanks`)
      .set("Authorization", `Bearer ${receiver.accessToken}`)
      .send({ throughNudgeId });
  }

  async function setCompleted(owner: VerifiedUser, todoId: number, completed: boolean) {
    await request(testContext.app.getHttpServer())
      .patch(`/v1/todos/${todoId}`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ completed })
      .expect(200);
  }

  async function getThanksPreview(owner: VerifiedUser, todoId: number) {
    const response = await request(testContext.app.getHttpServer())
      .get(`/v1/nudges/todos/${todoId}/thanks`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .expect(200);
    return nudgeThanksPreviewResponseSchema.parse(response.body.data);
  }

  it.each(["FREE", "ACTIVE"] as const)(
    "%s 사용자도 답장을 보내며 할 일 완료 상태는 바뀌지 않는다",
    async (subscriptionStatus) => {
      // Given
      const sender = await testContext.helpers.createVerifiedUser("sender@test.com", "Test1234!");
      const receiver = await testContext.helpers.createVerifiedUser(
        "receiver@test.com",
        "Test1234!",
      );
      await testContext.helpers.createFriendship(sender, receiver);
      await testContext.testDatabase
        .getClient()
        .update(userTable)
        .set({ subscriptionStatus })
        .where(eq(userTable.id, receiver.userId));
      const todo = await createTodo(receiver);
      const nudge = await sendNudge(sender, receiver, todo.id);
      const beforeReply = await unreadCount(receiver);

      // When
      const response = await reply(receiver, nudge.id, "STARTING").expect(200);
      const interaction = nudgeInteractionResponseSchema.parse(response.body.data);

      // Then
      expect([beforeReply, await unreadCount(receiver)]).toEqual([1, 0]);
      expect(interaction).toMatchObject({ replyKind: "STARTING", isAvailable: true });
      expect(interaction.readAt).not.toBeNull();
      expect(interaction.repliedAt).not.toBeNull();
      expect(interaction.todo?.completed).toBe(false);
      expect(
        await countNotifications(
          and(
            eq(notification.type, "NUDGE_REPLIED"),
            eq(notification.nudgeId, nudge.id),
            eq(notification.userId, sender.userId),
          ),
        ),
      ).toBe(1);
    },
  );

  it("같은 답장 동시 요청 20개에도 첫 답장 알림과 push outbox는 한 번만 저장한다", async () => {
    // Given
    const sender = await testContext.helpers.createVerifiedUser("sender@test.com", "Test1234!");
    const receiver = await testContext.helpers.createVerifiedUser("receiver@test.com", "Test1234!");
    await testContext.helpers.createFriendship(sender, receiver);
    const todo = await createTodo(receiver);
    const nudge = await sendNudge(sender, receiver, todo.id);

    // When
    const responses = await Promise.all(
      Array.from({ length: 20 }, () => reply(receiver, nudge.id, "THANKFUL").expect(200)),
    );

    // Then
    expect(
      responses.map(
        (response) => nudgeInteractionResponseSchema.parse(response.body.data).replyKind,
      ),
    ).toEqual(Array.from({ length: 20 }, () => "THANKFUL"));
    const notifications = await testContext.testDatabase.getClient().query.notification.findMany({
      where: { nudgeId: nudge.id, type: "NUDGE_REPLIED" },
      with: { pushDispatch: { with: { outbox: true } } },
    });
    expect(notifications).toHaveLength(1);
    expect(notifications[0]?.metadata).toMatchObject({ copyRevision: NOTIFICATION_COPY_REVISION });
    expect(notifications[0]?.pushDispatch?.outbox).toMatchObject({
      dispatchId: expect.any(Number),
    });
  });

  it("답장을 변경해도 첫 답장·읽음 시각을 유지하고 알림을 반복하지 않는다", async () => {
    // Given
    const sender = await testContext.helpers.createVerifiedUser("sender@test.com", "Test1234!");
    const receiver = await testContext.helpers.createVerifiedUser("receiver@test.com", "Test1234!");
    await testContext.helpers.createFriendship(sender, receiver);
    const todo = await createTodo(receiver);
    const nudge = await sendNudge(sender, receiver, todo.id);
    const first = await reply(receiver, nudge.id, "STARTING").expect(200);
    const original = nudgeInteractionResponseSchema.parse(first.body.data);

    // When
    const changed = await reply(receiver, nudge.id, "LATER").expect(200);
    const repeated = await reply(receiver, nudge.id, "LATER").expect(200);

    // Then
    const current = nudgeInteractionResponseSchema.parse(changed.body.data);
    expect(current).toMatchObject({
      replyKind: "LATER",
      readAt: original.readAt,
      repliedAt: original.repliedAt,
    });
    expect(nudgeInteractionResponseSchema.parse(repeated.body.data)).toEqual(current);
    expect(
      await countNotifications(
        and(eq(notification.nudgeId, nudge.id), eq(notification.type, "NUDGE_REPLIED")),
      ),
    ).toBe(1);
  });

  it("보낸 사람·제삼자는 답장을 보낼 수 없고 제삼자는 콕도 조회할 수 없다", async () => {
    // Given
    const sender = await testContext.helpers.createVerifiedUser("sender@test.com", "Test1234!");
    const receiver = await testContext.helpers.createVerifiedUser("receiver@test.com", "Test1234!");
    const stranger = await testContext.helpers.createVerifiedUser("stranger@test.com", "Test1234!");
    await testContext.helpers.createFriendship(sender, receiver);
    const todo = await createTodo(receiver);
    const nudge = await sendNudge(sender, receiver, todo.id);

    // When
    const senderReply = await reply(sender, nudge.id, "STARTING").expect(404);
    const strangerReply = await reply(stranger, nudge.id, "STARTING").expect(404);
    const strangerQuery = await request(testContext.app.getHttpServer())
      .get(`/v1/nudges/${nudge.id}/interaction`)
      .set("Authorization", `Bearer ${stranger.accessToken}`)
      .expect(404);

    // Then
    for (const response of [senderReply, strangerReply, strangerQuery]) {
      expect(response.body.error.code).toBe(ErrorCode.NUDGE_1105);
    }
    expect(await countNotifications(eq(notification.type, "NUDGE_REPLIED"))).toBe(0);
  });

  it("차단하면 받은 사람·보낸 사람 모두 그 콕을 열 수 없고 답장도 NUDGE_1105로 거부한다", async () => {
    // Given
    const sender = await testContext.helpers.createVerifiedUser("sender@test.com", "Test1234!");
    const receiver = await testContext.helpers.createVerifiedUser("receiver@test.com", "Test1234!");
    await testContext.helpers.createFriendship(sender, receiver);
    const todo = await createTodo(receiver);
    const nudge = await sendNudge(sender, receiver, todo.id);
    await request(testContext.app.getHttpServer())
      .post(`/v1/blocks/${sender.userId}`)
      .set("Authorization", `Bearer ${receiver.accessToken}`)
      .expect(200);

    // When
    const receiverQuery = await request(testContext.app.getHttpServer())
      .get(`/v1/nudges/${nudge.id}/interaction`)
      .set("Authorization", `Bearer ${receiver.accessToken}`)
      .expect(404);
    const senderQuery = await request(testContext.app.getHttpServer())
      .get(`/v1/nudges/${nudge.id}/interaction`)
      .set("Authorization", `Bearer ${sender.accessToken}`)
      .expect(404);
    const receiverReply = await reply(receiver, nudge.id, "STARTING").expect(404);

    // Then
    for (const response of [receiverQuery, senderQuery, receiverReply]) {
      expect(response.body.error.code).toBe(ErrorCode.NUDGE_1105);
    }
  });

  it("비공개로 변경한 할 일은 보낸 사람에게 가리고 답장을 차단한다", async () => {
    // Given
    const sender = await testContext.helpers.createVerifiedUser("sender@test.com", "Test1234!");
    const receiver = await testContext.helpers.createVerifiedUser("receiver@test.com", "Test1234!");
    await testContext.helpers.createFriendship(sender, receiver);
    const todo = await createTodo(receiver);
    const nudge = await sendNudge(sender, receiver, todo.id);
    await request(testContext.app.getHttpServer())
      .patch(`/v1/todos/${todo.id}`)
      .set("Authorization", `Bearer ${receiver.accessToken}`)
      .send({ visibility: "PRIVATE" })
      .expect(200);

    // When
    const query = await request(testContext.app.getHttpServer())
      .get(`/v1/nudges/${nudge.id}/interaction`)
      .set("Authorization", `Bearer ${sender.accessToken}`)
      .expect(200);
    const response = await reply(receiver, nudge.id, "STARTING").expect(409);

    // Then
    expect(nudgeInteractionResponseSchema.parse(query.body.data)).toMatchObject({
      todo: null,
      isAvailable: false,
    });
    expect(response.body.error.code).toBe(ErrorCode.NUDGE_1109);
  });

  it("캐시된 친구 정보가 있어도 친구 해제 직후에는 답장·감사를 차단한다", async () => {
    // Given
    const sender = await testContext.helpers.createVerifiedUser("sender@test.com", "Test1234!");
    const receiver = await testContext.helpers.createVerifiedUser("receiver@test.com", "Test1234!");
    await testContext.helpers.createFriendship(sender, receiver);
    const todo = await createTodo(receiver);
    const nudge = await sendNudge(sender, receiver, todo.id);
    await setCompleted(receiver, todo.id, true);
    await getThanksPreview(receiver, todo.id);
    await request(testContext.app.getHttpServer())
      .delete(`/v1/follows/${sender.userId}`)
      .set("Authorization", `Bearer ${receiver.accessToken}`)
      .expect(200);

    // When
    const response = await reply(receiver, nudge.id, "STARTING").expect(409);
    const thanks = await sendThanks(receiver, todo.id, nudge.id).expect(200);

    // Then
    expect(response.body.error.code).toBe(ErrorCode.NUDGE_1109);
    expect(sendNudgeThanksResponseSchema.parse(thanks.body.data).sentCount).toBe(0);
    expect((await getThanksPreview(receiver, todo.id)).recipients).toEqual([]);
  });

  it("완료 저장보다 먼저 온 미리보기는 빈 미리보기이고 완료 뒤에 친구를 보이며, 완료 전 감사 전송은 거절한다", async () => {
    // Given
    const sender = await testContext.helpers.createVerifiedUser("sender@test.com", "Test1234!");
    const receiver = await testContext.helpers.createVerifiedUser("receiver@test.com", "Test1234!");
    await testContext.helpers.createFriendship(sender, receiver);
    const todo = await createTodo(receiver);
    const nudge = await sendNudge(sender, receiver, todo.id);
    const getReleasedAppPreview = () =>
      request(testContext.app.getHttpServer())
        .get(`/v1/nudges/todos/${todo.id}/thanks`)
        .query({ limit: 20 })
        .set("Authorization", `Bearer ${receiver.accessToken}`)
        .expect(200);

    // When
    const beforeCompletion = await getReleasedAppPreview();
    const thanks = await sendThanks(receiver, todo.id, nudge.id).expect(409);
    await setCompleted(receiver, todo.id, true);
    const afterCompletion = await getReleasedAppPreview();

    // Then
    expect(nudgeThanksPreviewResponseSchema.parse(beforeCompletion.body.data)).toEqual({
      todoId: todo.id,
      throughNudgeId: null,
      recipients: [],
      totalRecipients: 0,
      nextCursor: null,
      hasNext: false,
      thankedRecipientCount: 0,
      lastThankedAt: null,
    });
    expect(thanks.body.error.code).toBe(ErrorCode.NUDGE_1110);
    expect(
      nudgeThanksPreviewResponseSchema
        .parse(afterCompletion.body.data)
        .recipients.map((friend) => friend.id),
    ).toEqual([sender.userId]);
  });

  it("같은 친구의 여러 콕을 묶고 감사 동시 요청 20개에도 친구별 한 번만 전한다", async () => {
    // Given
    const firstFriend = await testContext.helpers.createVerifiedUser("first@test.com", "Test1234!");
    const secondFriend = await testContext.helpers.createVerifiedUser(
      "second@test.com",
      "Test1234!",
    );
    const receiver = await testContext.helpers.createVerifiedUser("receiver@test.com", "Test1234!");
    await testContext.helpers.createFriendship(firstFriend, receiver);
    await testContext.helpers.createFriendship(secondFriend, receiver);
    const todo = await createTodo(receiver);
    await sendNudge(firstFriend, receiver, todo.id);
    await sendNudge(secondFriend, receiver, todo.id);
    await createNudgeRow(firstFriend.userId, receiver.userId, todo.id);
    await setCompleted(receiver, todo.id, true);
    const preview = await getThanksPreview(receiver, todo.id);
    expect(preview.recipients.map((friend) => friend.id).sort()).toEqual(
      [firstFriend.userId, secondFriend.userId].sort(),
    );
    if (preview.throughNudgeId === null) {
      throw new Error("감사 대상 콕이 필요합니다");
    }
    const throughNudgeId = preview.throughNudgeId;

    // When
    const responses = await Promise.all(
      Array.from({ length: 20 }, () => sendThanks(receiver, todo.id, throughNudgeId).expect(200)),
    );

    // Then
    expect(
      responses
        .map((response) => sendNudgeThanksResponseSchema.parse(response.body.data).sentCount)
        .sort((a, b) => b - a),
    ).toEqual([2, ...Array.from({ length: 19 }, () => 0)]);
    expect(await countThankedNudges(eq(nudgeTable.todoId, todo.id))).toBe(2);
    expect(
      await countNotifications(
        and(eq(notification.type, "NUDGE_THANKED"), eq(notification.todoId, todo.id)),
      ),
    ).toBe(2);
    expect((await getThanksPreview(receiver, todo.id)).recipients).toEqual([]);
  });

  it("미리보기 이후의 콕은 제외하고 완료를 취소했다 다시 완료해도 감사를 반복하지 않는다", async () => {
    // Given
    const firstFriend = await testContext.helpers.createVerifiedUser("first@test.com", "Test1234!");
    const secondFriend = await testContext.helpers.createVerifiedUser(
      "second@test.com",
      "Test1234!",
    );
    const receiver = await testContext.helpers.createVerifiedUser("receiver@test.com", "Test1234!");
    await testContext.helpers.createFriendship(firstFriend, receiver);
    await testContext.helpers.createFriendship(secondFriend, receiver);
    const todo = await createTodo(receiver);
    const nudge = await sendNudge(firstFriend, receiver, todo.id);
    await setCompleted(receiver, todo.id, true);
    await getThanksPreview(receiver, todo.id);
    const laterNudge = await createNudgeRow(secondFriend.userId, receiver.userId, todo.id);

    // When
    const first = await sendThanks(receiver, todo.id, nudge.id).expect(200);
    await setCompleted(receiver, todo.id, false);
    await setCompleted(receiver, todo.id, true);
    const repeated = await sendThanks(receiver, todo.id, nudge.id).expect(200);

    // Then
    expect(sendNudgeThanksResponseSchema.parse(first.body.data).sentCount).toBe(1);
    expect(sendNudgeThanksResponseSchema.parse(repeated.body.data).sentCount).toBe(0);
    const preview = await getThanksPreview(receiver, todo.id);
    expect(preview.throughNudgeId).toBe(laterNudge.id);
    expect(preview.recipients.map((friend) => friend.id)).toEqual([secondFriend.userId]);
    expect(preview.thankedRecipientCount).toBe(1);
    expect(preview.lastThankedAt).toEqual(expect.any(String));
  });

  it.each([
    { name: "버전 헤더가 없는 출시 앱", appVersion: null, code: ErrorCode.NUDGE_1105 },
    { name: "1.15.1 앱", appVersion: "1.15.1", code: ErrorCode.NUDGE_1105 },
    { name: "1.15.2 앱", appVersion: "1.15.2", code: ErrorCode.NUDGE_1111 },
  ])(
    "기능이 꺼지면 [$name]은 보낸 콕 목록에서 404 [$code]를 받는다",
    async ({ appVersion, code }) => {
      // Given
      const sender = await testContext.helpers.createVerifiedUser("sender@test.com", "Test1234!");
      interactionConfig.isEnabled = false;
      try {
        const pending = request(testContext.app.getHttpServer())
          .get("/v1/nudges/interactions")
          .query({ direction: "sent" })
          .set("Authorization", `Bearer ${sender.accessToken}`);

        // When
        const response = await (
          appVersion == null ? pending : pending.set("X-App-Version", appVersion)
        ).expect(404);

        // Then
        expect(response.body.error.code).toBe(code);
      } finally {
        interactionConfig.isEnabled = true;
      }
    },
  );

  it("다른 할 일의 콕을 감사 기준으로 보내면 거절한다", async () => {
    // Given
    const sender = await testContext.helpers.createVerifiedUser("sender@test.com", "Test1234!");
    const receiver = await testContext.helpers.createVerifiedUser("receiver@test.com", "Test1234!");
    await testContext.helpers.createFriendship(sender, receiver);
    const firstTodo = await createTodo(receiver);
    const secondTodo = await createTodo(receiver);
    const nudge = await sendNudge(sender, receiver, firstTodo.id);
    await setCompleted(receiver, secondTodo.id, true);

    // When
    const response = await sendThanks(receiver, secondTodo.id, nudge.id).expect(404);

    // Then
    expect(response.body.error.code).toBe(ErrorCode.NUDGE_1105);
    expect(await countThankedNudges()).toBe(0);
  });

  it("알림 저장이 실패하면 답장도 함께 롤백하고 다음 재시도는 성공한다", async () => {
    // Given
    const sender = await testContext.helpers.createVerifiedUser("sender@test.com", "Test1234!");
    const receiver = await testContext.helpers.createVerifiedUser("receiver@test.com", "Test1234!");
    await testContext.helpers.createFriendship(sender, receiver);
    const todo = await createTodo(receiver);
    const nudge = await sendNudge(sender, receiver, todo.id);
    vi.spyOn(testContext.module.get(NudgeNotifierPort), "recordInteraction").mockRejectedValueOnce(
      new Error("알림 저장 실패"),
    );

    // When
    await reply(receiver, nudge.id, "THANKFUL").expect(500);
    const rolledBack = await testContext.testDatabase.getClient().query.nudge.findFirst({
      where: { id: nudge.id },
    });
    const retried = await reply(receiver, nudge.id, "THANKFUL").expect(200);

    // Then
    expect(rolledBack).toMatchObject({ replyKind: null, repliedAt: null, readAt: null });
    expect(nudgeInteractionResponseSchema.parse(retried.body.data).replyKind).toBe("THANKFUL");
    expect(
      await countNotifications(
        and(eq(notification.type, "NUDGE_REPLIED"), eq(notification.nudgeId, nudge.id)),
      ),
    ).toBe(1);
  });

  it("콕 목록은 관계를 해제해도 조회되며 커서로 중복 없이 다음 페이지를 읽는다", async () => {
    // Given
    const sender = await testContext.helpers.createVerifiedUser("sender@test.com", "Test1234!");
    const receiver = await testContext.helpers.createVerifiedUser("receiver@test.com", "Test1234!");
    await testContext.helpers.createFriendship(sender, receiver);
    const todo = await createTodo(receiver);
    const firstNudge = await sendNudge(sender, receiver, todo.id);
    const secondNudge = await createNudgeRow(sender.userId, receiver.userId, todo.id);
    await request(testContext.app.getHttpServer())
      .delete(`/v1/follows/${sender.userId}`)
      .set("Authorization", `Bearer ${receiver.accessToken}`)
      .expect(200);

    // When
    const firstResponse = await request(testContext.app.getHttpServer())
      .get("/v1/nudges/interactions")
      .set("Authorization", `Bearer ${receiver.accessToken}`)
      .query({ direction: "received", limit: 1 })
      .expect(200);
    const firstPage = nudgeInteractionsResponseSchema.parse(firstResponse.body.data);
    const secondResponse = await request(testContext.app.getHttpServer())
      .get("/v1/nudges/interactions")
      .set("Authorization", `Bearer ${receiver.accessToken}`)
      .query({ direction: "received", limit: 1, cursor: firstPage.pagination.nextCursor })
      .expect(200);
    const secondPage = nudgeInteractionsResponseSchema.parse(secondResponse.body.data);

    // Then
    expect(firstPage.items.map((item) => item.id)).toEqual([secondNudge.id]);
    expect(firstPage.items[0]?.isAvailable).toBe(false);
    expect(firstPage.pagination.hasNext).toBe(true);
    expect(secondPage.items.map((item) => item.id)).toEqual([firstNudge.id]);
    expect(secondPage.pagination.hasNext).toBe(false);
  });

  it("구버전 알림 API와 헤더 없는 알림함은 새 유형을 제외하고 최신 알림함만 전체 읽음 처리한다", async () => {
    // Given
    const user = await testContext.helpers.createVerifiedUser("user@test.com", "Test1234!");
    await testContext.testDatabase
      .getClient()
      .insert(notification)
      .values([
        {
          userId: user.userId,
          type: "NUDGE_RECEIVED",
          title: "기존 콕",
          body: "기존 사용자도 읽을 수 있어요",
        },
        { userId: user.userId, type: "NUDGE_REPLIED", title: "답장", body: "곧 시작해요" },
        { userId: user.userId, type: "NUDGE_THANKED", title: "감사", body: "함께 해줘 고마워요" },
      ]);

    // When
    const original = await request(testContext.app.getHttpServer())
      .get("/v1/notifications")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .expect(200);
    const missingVersion = await request(testContext.app.getHttpServer())
      .get("/v1/notifications/inbox")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .expect(200);
    const latest = await request(testContext.app.getHttpServer())
      .get("/v1/notifications/inbox")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .set("X-App-Version", "1.11.0")
      .expect(200);
    const oldReadAll = await request(testContext.app.getHttpServer())
      .patch("/v1/notifications/read-all")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .expect(200);
    const remaining = await request(testContext.app.getHttpServer())
      .get("/v1/notifications/inbox/unread-count")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .set("X-App-Version", "1.11.0")
      .expect(200);
    const newReadAll = await request(testContext.app.getHttpServer())
      .patch("/v1/notifications/inbox/read-all")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .set("X-App-Version", "1.11.0")
      .expect(200);

    // Then
    expect(notificationListResponseSchema.parse(original.body.data)).toMatchObject({
      unreadCount: 1,
      hasMore: false,
    });
    expect(
      notificationInboxResponseSchema
        .parse(missingVersion.body.data)
        .notifications.map((item) => item.type),
    ).toEqual(["NUDGE_RECEIVED"]);
    expect(notificationInboxResponseSchema.parse(latest.body.data).notifications).toHaveLength(3);
    expect(notificationInboxResponseSchema.parse(latest.body.data).unreadCount).toBe(3);
    expect(oldReadAll.body.data.readCount).toBe(1);
    expect(remaining.body.data.unreadCount).toBe(2);
    expect(newReadAll.body.data.readCount).toBe(2);
  });
  it("페이지 미리보기는 같은 콕 경계를 유지하고 기존 요청은 모든 친구를 반환한다", async () => {
    // Given
    const owner = await testContext.helpers.createVerifiedUser("owner-page@test.com", "Test1234!");
    const firstFriend = await testContext.helpers.createVerifiedUser(
      "first-page@test.com",
      "Test1234!",
    );
    const secondFriend = await testContext.helpers.createVerifiedUser(
      "second-page@test.com",
      "Test1234!",
    );
    await testContext.helpers.createFriendship(firstFriend, owner);
    await testContext.helpers.createFriendship(secondFriend, owner);
    const todo = await createTodo(owner);
    await sendNudge(firstFriend, owner, todo.id);
    await sendNudge(secondFriend, owner, todo.id);
    await setCompleted(owner, todo.id, true);

    // When
    const firstResponse = await request(testContext.app.getHttpServer())
      .get(`/v1/nudges/todos/${todo.id}/thanks`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .query({ limit: 1 })
      .expect(200);
    const firstPage = nudgeThanksPreviewResponseSchema.parse(firstResponse.body.data);
    const secondResponse = await request(testContext.app.getHttpServer())
      .get(`/v1/nudges/todos/${todo.id}/thanks`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .query({ limit: 1, cursor: firstPage.nextCursor, throughNudgeId: firstPage.throughNudgeId })
      .expect(200);
    const secondPage = nudgeThanksPreviewResponseSchema.parse(secondResponse.body.data);
    const legacyPreview = await getThanksPreview(owner, todo.id);

    // Then
    expect(firstPage.totalRecipients).toBe(2);
    expect(firstPage.hasNext).toBe(true);
    expect(secondPage.hasNext).toBe(false);
    expect(secondPage.throughNudgeId).toBe(firstPage.throughNudgeId);
    expect(firstPage.recipients[0]?.id).not.toBe(secondPage.recipients[0]?.id);
    expect(legacyPreview.recipients).toHaveLength(2);
    const sent = await sendThanks(owner, todo.id, firstPage.throughNudgeId ?? 0).expect(200);
    expect(sent.body.data.sentCount).toBe(2);
  });

  it("감사 배치 알림 저장에 실패하면 모든 감사 상태를 롤백한다", async () => {
    // Given
    const sender = await testContext.helpers.createVerifiedUser(
      "thanks-sender@test.com",
      "Test1234!",
    );
    const owner = await testContext.helpers.createVerifiedUser(
      "thanks-owner@test.com",
      "Test1234!",
    );
    await testContext.helpers.createFriendship(sender, owner);
    const todo = await createTodo(owner);
    const nudge = await sendNudge(sender, owner, todo.id);
    await setCompleted(owner, todo.id, true);
    const notifier = testContext.module.get(NudgeNotifierPort);
    vi.spyOn(notifier, "recordInteractions").mockRejectedValueOnce(
      new Error("감사 알림 저장 실패"),
    );

    // When
    await sendThanks(owner, todo.id, nudge.id).expect(500);

    // Then
    const stored = await testContext.testDatabase.getClient().query.nudge.findFirst({
      where: { id: nudge.id },
    });
    expect(stored?.thankedAt).toBeNull();
    const retry = await sendThanks(owner, todo.id, nudge.id).expect(200);
    expect(retry.body.data.sentCount).toBe(1);
  });
});
