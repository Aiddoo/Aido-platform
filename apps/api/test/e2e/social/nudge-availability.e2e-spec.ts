import { friendsListResponseSchema } from "@aido/api/contracts/follow/v1";
import {
  invitedFriendsListResponseSchema,
  myInviteResponseSchema,
} from "@aido/api/contracts/invite/v1";
import { todoDetailsResponseSchema } from "@aido/api/contracts/todo-comment/v1";
import { friendTodoListResponseSchema } from "@aido/api/contracts/todo/v1";
import { ErrorCode } from "@aido/api/errors";
import { INVITE_QUALIFICATION, NUDGE_LIMITS, REMIND_NUDGE_LIMITS } from "@aido/api/vocabulary";
import request from "supertest";

import { InviteConfigPort } from "#api/modules/social/invites/application/ports/invite-config.port";
import { toIsoString } from "#api/shared/domain/time/instant";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { todayIn } from "#test/fixtures/platform/clock.fixture";

import type { VerifiedUser } from "../helpers/e2e-helpers.js";

const PASSWORD = "Test1234!";
const TIMEZONE = "Asia/Seoul";
const AVAILABLE = { state: "AVAILABLE", availableAt: null };
const UNAVAILABLE = { state: "UNAVAILABLE", availableAt: null };

function hoursAfter(sentAt: string, hours: number): string {
  return toIsoString(Temporal.Instant.from(sentAt).add({ hours }));
}

describe("목록의 콕 상태 HTTP (실제 DB)", () => {
  let testContext: E2eTestContext;

  beforeAll(async () => {
    testContext = await createE2eApp({
      customizeBuilder: (builder) =>
        builder.overrideProvider(InviteConfigPort).useValue({ isEnabled: true }),
    });
  }, 60_000);

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  beforeEach(async () => {
    await testContext.reset();
  });

  function givenUser(name: string): Promise<VerifiedUser> {
    return testContext.helpers.createVerifiedUser(`nudge-state-${name}@test.com`, PASSWORD);
  }

  function get(viewer: VerifiedUser, path: string, timezone = TIMEZONE) {
    return request(testContext.app.getHttpServer())
      .get(path)
      .set("Authorization", `Bearer ${viewer.accessToken}`)
      .set("X-Timezone", timezone);
  }

  function post(sender: VerifiedUser, path: string, body: object = {}) {
    return request(testContext.app.getHttpServer())
      .post(path)
      .set("Authorization", `Bearer ${sender.accessToken}`)
      .set("X-Timezone", TIMEZONE)
      .send(body);
  }

  async function givenTodo(owner: VerifiedUser, startDate: Temporal.PlainDate): Promise<number> {
    const categoryId = await testContext.helpers.getDefaultCategoryId(owner.accessToken);
    const response = await post(owner, "/v1/todos", {
      title: "오늘 할 일",
      startDate: startDate.toString(),
      visibility: "PUBLIC",
      categoryId,
    }).expect(201);
    return response.body.data.todo.id;
  }

  async function todoStates(viewer: VerifiedUser, owner: VerifiedUser) {
    const response = await get(viewer, `/v1/todos/friends/${owner.userId}`).expect(200);
    return friendTodoListResponseSchema
      .parse(response.body.data)
      .items.map((todo) => todo.nudgeAvailability);
  }

  async function todoDetails(viewer: VerifiedUser, todoId: number) {
    const response = await get(viewer, `/v1/todos/${todoId}/details`).expect(200);
    return todoDetailsResponseSchema.parse(response.body.data).todo;
  }

  async function friendStates(viewer: VerifiedUser, timezone?: string) {
    const response = await get(viewer, "/v1/follows/friends", timezone).expect(200);
    return friendsListResponseSchema
      .parse(response.body.data)
      .friends.map((friend) => friend.remindNudgeAvailability);
  }

  it("같은 할 일을 보는 두 친구 중 콕을 보낸 사람만 SENT가 된다", async () => {
    // Given
    const [owner, sender, other] = await Promise.all([
      givenUser("owner"),
      givenUser("sender"),
      givenUser("other"),
    ]);
    await testContext.helpers.createFriendship(sender, owner);
    await testContext.helpers.createFriendship(other, owner);
    const todoId = await givenTodo(owner, todayIn(TIMEZONE));
    const before = [await todoStates(sender, owner), await todoStates(other, owner)];

    // When
    const sent = await post(sender, "/v1/nudges", { receiverId: owner.userId, todoId }).expect(201);

    // Then
    expect(before).toEqual([[AVAILABLE], [AVAILABLE]]);
    expect(await todoStates(sender, owner)).toEqual([
      {
        state: "SENT",
        availableAt: hoursAfter(sent.body.data.nudge.createdAt, NUDGE_LIMITS.COOLDOWN_HOURS),
      },
    ]);
    expect(await todoStates(other, owner)).toEqual([AVAILABLE]);
  });

  it("할 일 상세의 상태는 목록 줄과 같고 주인의 상세에는 키가 없다", async () => {
    // Given
    const [owner, sender] = await Promise.all([givenUser("owner"), givenUser("sender")]);
    await testContext.helpers.createFriendship(sender, owner);
    const todoId = await givenTodo(owner, todayIn(TIMEZONE));
    const before = await todoDetails(sender, todoId);

    // When
    await post(sender, "/v1/nudges", { receiverId: owner.userId, todoId }).expect(201);
    const after = await todoDetails(sender, todoId);

    // Then
    expect(before.nudgeAvailability).toEqual(AVAILABLE);
    expect(after.nudgeAvailability).toMatchObject({ state: "SENT" });
    expect([after.nudgeAvailability]).toEqual(await todoStates(sender, owner));
    expect(await todoDetails(owner, todoId)).not.toHaveProperty("nudgeAvailability");
  });

  it("친구 목록의 상태는 리마인드 콕 보내기의 결과와 같다", async () => {
    // Given
    const [friend, sender] = await Promise.all([givenUser("friend"), givenUser("sender")]);
    await testContext.helpers.createFriendship(sender, friend);
    const before = await friendStates(sender);

    // When
    const sent = await post(sender, "/v1/nudges/remind", { receiverId: friend.userId }).expect(201);
    const afterSent = await friendStates(sender);
    await givenTodo(friend, todayIn(TIMEZONE));
    const afterTodo = await friendStates(sender);
    const rejected = await post(sender, "/v1/nudges/remind", { receiverId: friend.userId });

    // Then
    expect(before).toEqual([AVAILABLE]);
    expect(afterSent).toEqual([
      {
        state: "SENT",
        availableAt: hoursAfter(
          sent.body.data.remindNudge.createdAt,
          REMIND_NUDGE_LIMITS.COOLDOWN_HOURS,
        ),
      },
    ]);
    expect(afterTodo).toEqual([UNAVAILABLE]);
    expect(rejected.body.error.code).toBe(ErrorCode.NUDGE_1107);
  });

  it("알림을 끈 친구에게도 보낼 수 있다고 하고 실제로 보내진다", async () => {
    // Given
    const [friend, sender] = await Promise.all([givenUser("muted"), givenUser("sender")]);
    await testContext.helpers.createFriendship(sender, friend);
    await request(testContext.app.getHttpServer())
      .patch("/v1/auth/preference")
      .set("Authorization", `Bearer ${friend.accessToken}`)
      .send({ pushEnabled: false })
      .expect(200);

    // When
    const states = await friendStates(sender);

    // Then
    expect(states).toEqual([AVAILABLE]);
    await post(sender, "/v1/nudges/remind", { receiverId: friend.userId }).expect(201);
  });

  it("차단하면 친구 목록에서는 빠지고 초대한 친구 줄은 UNAVAILABLE이 된다", async () => {
    // Given
    const [invitee, inviter] = await Promise.all([givenUser("invitee"), givenUser("inviter")]);
    const invite = await get(inviter, "/v1/invites/me").expect(200);
    const { code } = myInviteResponseSchema.parse(invite.body.data);
    await post(invitee, `/v1/invites/${code}/redeem`).expect(200);
    const invitedFriends = async () => {
      const response = await get(inviter, "/v1/invites/me/invitees").expect(200);
      return invitedFriendsListResponseSchema.parse(response.body.data).items;
    };
    const [before] = await invitedFriends();

    // When
    await post(invitee, `/v1/blocks/${inviter.userId}`).expect(200);

    // Then
    expect(before?.remindNudgeAvailability).toEqual(AVAILABLE);
    expect(before?.expiresAt).toBe(
      hoursAfter(before?.joinedAt ?? "", INVITE_QUALIFICATION.EXPIRE_AFTER_DAYS * 24),
    );
    expect(await friendStates(inviter)).toEqual([]);
    const [blocked] = await invitedFriends();
    expect(blocked?.remindNudgeAvailability).toEqual(UNAVAILABLE);
  });
});
