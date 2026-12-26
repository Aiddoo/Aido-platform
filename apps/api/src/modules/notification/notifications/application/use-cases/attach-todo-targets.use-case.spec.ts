import type { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { AttachTodoTargetsUseCase } from "./attach-todo-targets.use-case.js";

const TARGETS = new Map([[42, { ownerId: UserId.reconstitute("owner-1"), date: "2026-10-27" }]]);

function setup() {
  const requestedTodoIds: number[][] = [];
  const useCase = new AttachTodoTargetsUseCase({
    todoTargetReader: {
      listTodoTargets: async (todoIds: readonly TodoId[]) => {
        requestedTodoIds.push(todoIds.map((todoId) => todoId.value));
        return TARGETS;
      },
    },
  });
  return { requestedTodoIds, useCase };
}

describe("AttachTodoTargetsUseCase — 알림에 할 일 주인과 날짜 더하기", () => {
  it("할 일이 없는 알림은 그대로 두고 할 일을 읽지 않는다", async () => {
    // Given
    const { requestedTodoIds, useCase } = setup();
    const input = { userId: "user-1", type: "SYSTEM_NOTICE" as const, title: "제목", body: "본문" };

    // When
    const result = await useCase.execute([input]);

    // Then
    expect(result).toEqual([input]);
    expect(requestedTodoIds).toEqual([]);
  });

  it("할 일 알림은 기존 metadata를 지키며 할 일 주인과 날짜를 더하고 지워진 할 일은 그대로 둔다", async () => {
    // Given
    const { requestedTodoIds, useCase } = setup();
    const comment = {
      userId: "user-1",
      type: "TODO_SHARED" as const,
      title: "제목",
      body: "본문",
      todoId: 42,
      metadata: { commentId: "comment-1" },
    };
    const deleted = { ...comment, todoId: 7, metadata: null };

    // When
    const result = await useCase.execute([comment, deleted]);

    // Then
    expect(result).toEqual([
      {
        ...comment,
        metadata: { commentId: "comment-1", todoOwnerId: "owner-1", todoDate: "2026-10-27" },
      },
      deleted,
    ]);
    expect(requestedTodoIds).toEqual([[42, 7]]);
  });
});
