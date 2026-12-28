import { ErrorCode } from "@aido/api/errors";

import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { InMemoryNudgeAvailabilityReader } from "#test/doubles/social/in-memory-nudge-availability.reader";
import {
  createPlanningTodoFixture,
  createPlanningTodo,
  PLANNING_INSTANT,
} from "#test/fixtures/planning/planning-todos.fixture";
import { createTodoReadModelFromRecord } from "#test/fixtures/planning/todo-response.fixture";

import { ListFriendTodosUseCase } from "./list-friend-todos.use-case.js";

describe("친구 할 일 목록 조회", () => {
  let fixture: ReturnType<typeof createPlanningTodoFixture>;
  let nudgeAvailabilityReader: InMemoryNudgeAvailabilityReader;
  let useCase: ListFriendTodosUseCase;
  beforeEach(() => {
    fixture = createPlanningTodoFixture({ todos: [createPlanningTodo()] });
    nudgeAvailabilityReader = new InMemoryNudgeAvailabilityReader();
    useCase = new ListFriendTodosUseCase({ ...fixture, nudgeAvailabilityReader });
  });

  it("첫 페이지를 캐시한 뒤 조회 결과가 없어도 같은 페이지를 반환한다", async () => {
    // Given
    fixture.friendIds.add("friend-user");
    fixture.todoReadRepository.queryResults = [
      createTodoReadModelFromRecord(createPlanningTodo("friend-user", 2)),
    ];
    const input = { userId: fixture.userId, friendUserId: "friend-user", timezone: "Asia/Seoul" };
    // When
    const first = await useCase.execute(input);
    fixture.todoReadRepository.queryResults = [];
    const cached = await useCase.execute(input);
    // Then
    expect(cached).toEqual(first);
    expect(cached.items[0]?.userId).toBe("friend-user");
  });
  it("같은 캐시 페이지를 보는 두 사람에게 저마다 자기가 보낸 콕만으로 상태를 준다", async () => {
    // Given
    const cachedTodo = createTodoReadModelFromRecord(createPlanningTodo("friend-user", 2));
    fixture.friendIds.add("friend-user");
    fixture.todoReadRepository.queryResults = [cachedTodo];
    nudgeAvailabilityReader.recordSent("sender", 2, PLANNING_INSTANT.subtract({ hours: 1 }));
    const query = { friendUserId: "friend-user", timezone: "Asia/Seoul" };
    // When
    const sender = await useCase.execute({ ...query, userId: "sender" });
    fixture.todoReadRepository.queryResults = [];
    const other = await useCase.execute({ ...query, userId: "other" });
    const { page } = await fixture.todoCache.readFriendTodosFirstPage({
      ownerUserId: UserId.reconstitute("friend-user"),
      startDate: "-",
      endDate: "-",
      size: 20,
    });
    // Then
    expect(sender.items.map((todo) => todo.nudgeAvailability)).toEqual([
      { state: "SENT", availableAt: PLANNING_INSTANT.add({ hours: 23 }) },
    ]);
    expect(other.items.map((todo) => todo.nudgeAvailability)).toEqual([
      { state: "AVAILABLE", availableAt: null },
    ]);
    expect(page?.items).toEqual([cachedTodo]);
  });
  it.each([
    // 2026-05-15T03:00Z는 서울 5월 15일, 로스앤젤레스 5월 14일이다
    { timezone: "Asia/Seoul", state: "AVAILABLE" },
    { timezone: "America/Los_Angeles", state: "UNAVAILABLE" },
  ])("[$timezone]에서 보면 5월 15일 할 일의 콕 상태는 [$state]다", async ({ timezone, state }) => {
    // Given
    fixture.friendIds.add("friend-user");
    fixture.todoReadRepository.queryResults = [
      createTodoReadModelFromRecord(createPlanningTodo("friend-user", 2)),
    ];
    // When
    const page = await useCase.execute({
      userId: fixture.userId,
      friendUserId: "friend-user",
      timezone,
    });
    // Then
    expect(page.items[0]?.nudgeAvailability.state).toBe(state);
  });
  it("캐시가 있어도 맞팔이 해제되면 거부한다", async () => {
    // Given
    fixture.friendIds.add("friend-user");
    const input = { userId: fixture.userId, friendUserId: "friend-user", timezone: "Asia/Seoul" };
    await useCase.execute(input);
    fixture.friendIds.clear();
    // When
    const result = useCase.execute(input);
    // Then
    await expect(result).rejects.toMatchObject({
      errorCode: ErrorCode.FOLLOW_0906,
      details: { targetUserId: "friend-user" },
    });
  });
  it("날짜와 size가 다른 첫 페이지를 분리하고 커서 페이지는 캐시를 우회한다", async () => {
    // Given
    fixture.friendIds.add("friend-user");
    const input = {
      userId: fixture.userId,
      friendUserId: "friend-user",
      timezone: "Asia/Seoul",
      size: 2,
      startDate: Temporal.PlainDate.from("2026-05-01"),
      endDate: Temporal.PlainDate.from("2026-05-31"),
    };
    fixture.todoReadRepository.queryResults = [
      createTodoReadModelFromRecord(createPlanningTodo("friend-user", 3)),
    ];
    await useCase.execute(input);
    fixture.todoReadRepository.queryResults = [
      createTodoReadModelFromRecord(createPlanningTodo("friend-user", 2)),
    ];
    // When
    const cursorPage = await useCase.execute({ ...input, cursor: 3 });
    const stored = await fixture.todoCache.readFriendTodosFirstPage({
      ownerUserId: UserId.reconstitute("friend-user"),
      startDate: "2026-05-01",
      endDate: "2026-05-31",
      size: 2,
    });
    // Then
    expect(cursorPage.items[0]?.id).toBe(2);
    expect(stored.page?.items[0]?.id).toBe(3);
    expect(
      (
        await fixture.todoCache.readFriendTodosFirstPage({
          ownerUserId: UserId.reconstitute("friend-user"),
          startDate: "-",
          endDate: "-",
          size: 2,
        })
      ).page,
    ).toBeUndefined();
  });
  it("잘못된 날짜는 친구 권한 오류보다 먼저 반환한다", async () => {
    // When
    const result = useCase.execute({
      userId: fixture.userId,
      friendUserId: "friend-user",
      timezone: "Asia/Seoul",
      startDate: Temporal.PlainDate.from("2026-05-16"),
      endDate: Temporal.PlainDate.from("2026-05-15"),
    });
    // Then
    await expect(result).rejects.toMatchObject({ errorCode: ErrorCode.SYS_0002 });
  });
});
