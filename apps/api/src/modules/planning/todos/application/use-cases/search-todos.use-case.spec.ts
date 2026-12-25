import { ErrorCode } from "@aido/api/errors";

import { TodoId } from "#api/modules/planning/todos/domain/todo-id.vo";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  createPlanningTodo,
  createPlanningTodoFixture,
} from "#test/fixtures/planning/planning-todos.fixture";

import type { TodoSearchQuery } from "../ports/todo-search.reader.port.js";
import { SearchTodosUseCase } from "./search-todos.use-case.js";

function setUp(input: { readonly foundIds: readonly number[]; readonly now?: string }) {
  const fixture = createPlanningTodoFixture({
    now: Temporal.Instant.from(input.now ?? "2026-05-15T03:00:00Z"),
    todos: input.foundIds.map((id) => createPlanningTodo("planning-user", id)),
  });
  const steps: string[] = [];
  const queries: TodoSearchQuery[] = [];
  const useCase = new SearchTodosUseCase({
    ...fixture,
    seriesCatchUp: {
      execute: async () => {
        steps.push("반복 채우기");
        return undefined;
      },
    },
    searchReader: {
      search: async (query) => {
        steps.push("검색");
        queries.push(query);
        return input.foundIds.slice(0, query.limit).map((id) => TodoId.reconstitute(id));
      },
    },
  });
  return { fixture, steps, queries, useCase };
}

describe("할 일 검색", () => {
  it("반복을 먼저 채우고 다듬은 검색어·사용자 날짜·한 줄 더 읽는 개수를 넘긴다", async () => {
    // Given
    // UTC로는 5월 15일이고 서울은 16일이다
    const { fixture, steps, queries, useCase } = setUp({
      foundIds: [],
      now: "2026-05-15T15:30:00Z",
    });

    // When
    await useCase.execute({
      userId: fixture.userId,
      term: "  회의 ",
      timezone: "Asia/Seoul",
      sort: "SCHEDULED_DATE",
      cursor: 40,
      size: 10,
    });

    // Then
    expect(steps).toEqual(["반복 채우기", "검색"]);
    expect(queries).toEqual([
      {
        userId: UserId.reconstitute(fixture.userId),
        term: expect.objectContaining({ value: "회의" }),
        today: Temporal.PlainDate.from("2026-05-16"),
        sort: "SCHEDULED_DATE",
        cursor: 40,
        limit: 11,
      },
    ]);
  });

  it("시간대 헤더가 없으면 저장된 사용자 시간대로 오늘을 정한다", async () => {
    // Given
    const { fixture, queries, useCase } = setUp({ foundIds: [], now: "2026-05-15T15:30:00Z" });

    // When
    await useCase.execute({
      userId: fixture.userId,
      term: "회의",
      timezone: undefined,
      sort: "LATEST",
    });

    // Then
    expect(queries[0]?.today.toString()).toBe("2026-05-16");
  });

  it("찾은 id 순서를 지키고 남은 것이 있으면 마지막 줄의 id를 다음 커서로 준다", async () => {
    // Given
    const { fixture, useCase } = setUp({ foundIds: [9, 5, 2] });

    // When
    const page = await useCase.execute({
      userId: fixture.userId,
      term: "회의",
      timezone: "Asia/Seoul",
      sort: "LATEST",
      size: 2,
    });

    // Then
    expect(page.items.map((todo) => todo.id)).toEqual([9, 5]);
    expect(page.pagination).toEqual({ nextCursor: 5, hasNext: true, size: 2 });
  });

  it("검색어가 비면 SYS_0002이고 아무것도 읽지 않는다", async () => {
    // Given
    const { fixture, steps, useCase } = setUp({ foundIds: [1] });

    // When
    const searching = useCase.execute({
      userId: fixture.userId,
      term: "  ",
      timezone: undefined,
      sort: "LATEST",
    });

    // Then
    await expect(searching).rejects.toMatchObject({ errorCode: ErrorCode.SYS_0002 });
    expect(steps).toEqual([]);
  });
});
