import { ErrorCode } from "@aido/api/errors";
import { NUDGE_LIMITS } from "@aido/api/vocabulary";

import {
  TODO_COMMENT_FIXTURE_FRIEND_ID,
  TODO_COMMENT_FIXTURE_OWNER_ID,
  TODO_COMMENT_FIXTURE_TODO_ID,
  TODO_COMMENT_FIXTURE_VIEWER_ID,
} from "#test/fixtures/engagement/todo-comment.fixture";
import {
  createTodoCommentsFixture,
  type TodoCommentsFixture,
} from "#test/fixtures/engagement/todo-comments.fixture";
import { createTodoReadModelFixture } from "#test/fixtures/planning/todo-read-model.fixture";

import { GetTodoDetailsUseCase } from "./get-todo-details.use-case.js";

const TODO_ID = TODO_COMMENT_FIXTURE_TODO_ID;

describe("GetTodoDetailsUseCase — 할 일 상세와 조회 수", () => {
  let fixture: TodoCommentsFixture;

  beforeEach(() => {
    fixture = createTodoCommentsFixture();
    fixture.reader.details.set(TODO_ID, {
      todo: createTodoReadModelFixture({ id: TODO_ID, userId: TODO_COMMENT_FIXTURE_OWNER_ID }),
      ownerPreferences: null,
      owner: { id: TODO_COMMENT_FIXTURE_OWNER_ID, name: "작성자", profileImage: null },
      viewCount: 3,
      commentCount: 2,
      isOwner: false,
    });
    fixture.engagementCounter.viewCounts.set(TODO_ID, 3);
  });

  it("주인이 열면 조회 수를 올리지 않는다", async () => {
    // When
    const details = await new GetTodoDetailsUseCase(fixture).execute({
      todoId: TODO_ID,
      viewerId: TODO_COMMENT_FIXTURE_OWNER_ID,
      timezone: "UTC",
    });

    // Then
    expect({ isOwner: details.isOwner, viewCount: details.viewCount }).toEqual({
      isOwner: true,
      viewCount: 3,
    });
    expect(fixture.engagementCounter.viewCounts.get(TODO_ID)).toBe(3);
  });

  it("같은 방문자가 여러 번 열어도 조회 수는 한 번만 늘린다", async () => {
    // Given
    const useCase = new GetTodoDetailsUseCase(fixture);

    // When
    const first = await useCase.execute({
      todoId: TODO_ID,
      viewerId: TODO_COMMENT_FIXTURE_VIEWER_ID,
      timezone: "UTC",
    });
    const second = await useCase.execute({
      todoId: TODO_ID,
      viewerId: TODO_COMMENT_FIXTURE_VIEWER_ID,
      timezone: "UTC",
    });
    const other = await useCase.execute({
      todoId: TODO_ID,
      viewerId: TODO_COMMENT_FIXTURE_FRIEND_ID,
      timezone: "UTC",
    });

    // Then
    expect([first.viewCount, second.viewCount, other.viewCount]).toEqual([4, 4, 5]);
  });

  it("볼 수 없는 할 일은 TODO_0801로 거부하고 조회를 남기지 않는다", async () => {
    // Given
    fixture.reader.revokeAccess(TODO_ID, TODO_COMMENT_FIXTURE_VIEWER_ID);

    // When
    const opening = new GetTodoDetailsUseCase(fixture).execute({
      todoId: TODO_ID,
      viewerId: TODO_COMMENT_FIXTURE_VIEWER_ID,
      timezone: "UTC",
    });

    // Then
    await expect(opening).rejects.toMatchObject({ errorCode: ErrorCode.TODO_0801 });
    expect(fixture.engagementCounter.viewCounts.get(TODO_ID)).toBe(3);
  });

  it("한쪽만 수락한 친구는 상세를 볼 수 있어도 콕 보내기처럼 canNudge가 false다", async () => {
    // Given
    // 고정 시계는 UTC 2026-08-26 01:00이다
    fixture.reader.details.set(TODO_ID, {
      todo: createTodoReadModelFixture({
        id: TODO_ID,
        userId: TODO_COMMENT_FIXTURE_OWNER_ID,
        startDate: "2026-08-26",
      }),
      ownerPreferences: null,
      owner: { id: TODO_COMMENT_FIXTURE_OWNER_ID, name: "작성자", profileImage: null },
      viewCount: 3,
      commentCount: 2,
      isOwner: false,
    });
    fixture.mutualFriendReader.removeMutual(
      TODO_COMMENT_FIXTURE_OWNER_ID,
      TODO_COMMENT_FIXTURE_VIEWER_ID,
    );

    // When
    const details = await new GetTodoDetailsUseCase(fixture).execute({
      todoId: TODO_ID,
      viewerId: TODO_COMMENT_FIXTURE_VIEWER_ID,
      timezone: "UTC",
    });

    // Then
    expect(details.permissions).toEqual({
      canEdit: false,
      canComment: true,
      canNudge: false,
      canThank: false,
    });
  });

  it.each([
    { name: "끝내지 않은 오늘 할 일", todo: { startDate: "2026-08-26" }, canNudge: true },
    {
      name: "오늘 끝낸 할 일",
      todo: { startDate: "2026-08-26", completed: true },
      canNudge: false,
    },
    { name: "내일 할 일", todo: { startDate: "2026-08-27" }, canNudge: false },
  ])(
    "친구가 보는 [$name]은 콕 보내기와 같은 규칙으로 canNudge가 [$canNudge]다",
    async ({ todo, canNudge }) => {
      // Given
      // 고정 시계는 UTC 2026-08-26 01:00이다
      fixture.reader.details.set(TODO_ID, {
        todo: createTodoReadModelFixture({
          id: TODO_ID,
          userId: TODO_COMMENT_FIXTURE_OWNER_ID,
          ...todo,
        }),
        ownerPreferences: null,
        owner: { id: TODO_COMMENT_FIXTURE_OWNER_ID, name: "작성자", profileImage: null },
        viewCount: 3,
        commentCount: 2,
        isOwner: false,
      });

      // When
      const details = await new GetTodoDetailsUseCase(fixture).execute({
        todoId: TODO_ID,
        viewerId: TODO_COMMENT_FIXTURE_VIEWER_ID,
        timezone: "UTC",
      });

      // Then
      expect(details.permissions).toEqual({
        canEdit: false,
        canComment: true,
        canNudge,
        canThank: false,
      });
    },
  );

  describe("콕 상태", () => {
    function givenTodo(startDate: string) {
      fixture.reader.details.set(TODO_ID, {
        todo: createTodoReadModelFixture({
          id: TODO_ID,
          userId: TODO_COMMENT_FIXTURE_OWNER_ID,
          startDate,
        }),
        ownerPreferences: null,
        owner: { id: TODO_COMMENT_FIXTURE_OWNER_ID, name: "작성자", profileImage: null },
        viewCount: 3,
        commentCount: 2,
        isOwner: false,
      });
    }

    function open(viewerId: string) {
      return new GetTodoDetailsUseCase(fixture).execute({
        todoId: TODO_ID,
        viewerId,
        timezone: "UTC",
      });
    }

    it("오늘 할 일은 콕을 보낸 친구에게만 SENT이고 다른 친구에게는 AVAILABLE이다", async () => {
      // Given
      givenTodo("2026-08-26");
      const sentAt = fixture.clock.now().subtract({ hours: 1 });
      fixture.nudgeAvailabilityReader.recordSent(TODO_COMMENT_FIXTURE_VIEWER_ID, TODO_ID, sentAt);

      // When
      const sender = await open(TODO_COMMENT_FIXTURE_VIEWER_ID);
      const other = await open(TODO_COMMENT_FIXTURE_FRIEND_ID);

      // Then
      expect(sender.nudgeAvailability).toEqual({
        state: "SENT",
        availableAt: sentAt.add({ hours: NUDGE_LIMITS.COOLDOWN_HOURS }),
      });
      expect(other.nudgeAvailability).toEqual({ state: "AVAILABLE", availableAt: null });
    });

    it("콕을 찌를 수 없는 할 일은 보낸 콕을 읽지 않고 UNAVAILABLE이다", async () => {
      // Given
      givenTodo("2026-08-27");

      // When
      const details = await open(TODO_COMMENT_FIXTURE_VIEWER_ID);

      // Then
      expect(details.nudgeAvailability).toEqual({ state: "UNAVAILABLE", availableAt: null });
      expect(fixture.nudgeAvailabilityReader.readCount).toBe(0);
    });

    it("주인에게는 콕 상태를 주지 않는다", async () => {
      // Given
      givenTodo("2026-08-26");

      // When
      const details = await open(TODO_COMMENT_FIXTURE_OWNER_ID);

      // Then
      expect(details.nudgeAvailability).toBeNull();
    });
  });

  it.each([
    { name: "끝낸 공개 할 일", todo: { completed: true }, canThank: true },
    { name: "끝내지 않은 할 일", todo: { completed: false }, canThank: false },
    {
      name: "끝낸 비공개 할 일",
      todo: { completed: true, visibility: "PRIVATE" as const },
      canThank: false,
    },
  ])(
    "주인이 보는 [$name]은 감사 보내기와 같은 규칙으로 canThank가 [$canThank]다",
    async ({ todo, canThank }) => {
      // Given
      fixture.reader.details.set(TODO_ID, {
        todo: createTodoReadModelFixture({
          id: TODO_ID,
          userId: TODO_COMMENT_FIXTURE_OWNER_ID,
          ...todo,
        }),
        ownerPreferences: null,
        owner: { id: TODO_COMMENT_FIXTURE_OWNER_ID, name: "작성자", profileImage: null },
        viewCount: 3,
        commentCount: 2,
        isOwner: true,
      });

      // When
      const details = await new GetTodoDetailsUseCase(fixture).execute({
        todoId: TODO_ID,
        viewerId: TODO_COMMENT_FIXTURE_OWNER_ID,
        timezone: "UTC",
      });

      // Then
      expect(details.permissions).toEqual({
        canEdit: true,
        canComment: true,
        canNudge: false,
        canThank,
      });
    },
  );
});
