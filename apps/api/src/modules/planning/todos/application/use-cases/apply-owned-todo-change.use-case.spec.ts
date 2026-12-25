import { ErrorCode } from "@aido/api/errors";

import {
  createPlanningTodo,
  createPlanningTodoFixture,
  snapshotTodoRecord,
} from "#test/fixtures/planning/planning-todos.fixture";

import { TodoTitle } from "../../../shared/domain/todo-title.vo.js";
import { TodoLogEvent } from "../todos.log-events.js";

describe("ApplyOwnedTodoChangeUseCase — 소유자의 할 일 고치기", () => {
  it("바꾼 할 일을 저장하고 이벤트를 낸 뒤 고친 할 일과 로그를 남긴다", async () => {
    // Given
    const fixture = createPlanningTodoFixture({ todos: [createPlanningTodo()] });

    // When
    const result = await fixture.applyOwnedTodoChange.execute({
      id: 1,
      userId: fixture.userId,
      logEvent: TodoLogEvent.ITEM_UPDATED,
      logDetails: { itemId: 7 },
      change: (todo, now) => todo.rename(TodoTitle.create("바뀐 제목"), now),
    });

    // Then
    expect(result.title).toBe("바뀐 제목");
    expect(fixture.records.get(1)?.title).toBe("바뀐 제목");
    expect(fixture.eventPublisher.publishedEvents.map(({ eventName }) => eventName)).toEqual([
      "planning.todo.updated",
    ]);
    expect(fixture.logger.messages).toEqual([
      { event: TodoLogEvent.ITEM_UPDATED, todoId: 1, userId: fixture.userId, itemId: 7 },
    ]);
  });

  it("바뀐 것이 없다고 답하면 저장과 이벤트를 건너뛰고 지금 할 일을 준다", async () => {
    // Given
    const fixture = createPlanningTodoFixture({ todos: [createPlanningTodo()] });
    const before = snapshotTodoRecord(fixture.records.get(1));

    // When
    const result = await fixture.applyOwnedTodoChange.execute({
      id: 1,
      userId: fixture.userId,
      logEvent: TodoLogEvent.TITLE_UPDATED,
      change: (todo, now) => {
        todo.rename(TodoTitle.create("저장하지 않을 제목"), now);
        return false;
      },
    });

    // Then
    expect(result.title).toBe(before?.title);
    expect(fixture.records.get(1)).toEqual(before);
    expect(fixture.eventPublisher.publishedEvents).toEqual([]);
  });

  it("남의 할 일은 바꾸기를 부르지 않고 TODO_0801로 거부한다", async () => {
    // Given
    const fixture = createPlanningTodoFixture({ todos: [createPlanningTodo()] });
    const changedTodoIds: number[] = [];

    // When
    const result = fixture.applyOwnedTodoChange.execute({
      id: 1,
      userId: "other-user",
      logEvent: TodoLogEvent.TITLE_UPDATED,
      change: (todo) => {
        changedTodoIds.push(todo.id.value);
        return true;
      },
    });

    // Then
    await expect(result).rejects.toMatchObject({ errorCode: ErrorCode.TODO_0801 });
    expect(changedTodoIds).toEqual([]);
    expect(fixture.logger.messages).toEqual([]);
  });
});
