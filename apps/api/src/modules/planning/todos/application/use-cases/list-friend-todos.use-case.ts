import { zip } from "es-toolkit";

import type { NudgeAvailabilityReaderPort } from "#api/modules/social/nudges/social-nudges-queries.public";
import { clampPageSize, type CursorPage, toCursorPage } from "#api/shared/application/cursor-page";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import { TodoId } from "../../domain/todo-id.vo.js";
import { type FriendPort } from "../ports/friend.port.js";
import { type TodoCachePort } from "../ports/todo-cache.port.js";
import { type TodoReadRepositoryPort } from "../ports/todo-read.repository.port.js";
import type { ListFriendTodosParams } from "../ports/todo-read.repository.port.js";
import type { FriendTodoListItemReadModel } from "../read-models/friend-todo-list-item.read-model.js";
import type { FriendTodoReadModel } from "../read-models/todo.read-model.js";
import { friendTodosForbidden, invalidDateRange } from "../todos.errors.js";

interface GetFriendTodosParams {
  readonly userId: string;
  readonly friendUserId: string;
  readonly timezone: string;
  readonly cursor?: number;
  readonly size?: number;
  readonly startDate?: Temporal.PlainDate;
  readonly endDate?: Temporal.PlainDate;
}

export type GetFriendTodosInput = GetFriendTodosParams;

interface GetFriendTodosDependencies {
  readonly todoReadRepository: Pick<TodoReadRepositoryPort, "listPublicTodosByUserId">;
  readonly friendPort: Pick<FriendPort, "isMutualFriend">;
  readonly todoCache: Pick<
    TodoCachePort,
    "readFriendTodosFirstPage" | "storeFriendTodosFirstPageIfCurrent"
  >;
  readonly nudgeAvailabilityReader: Pick<NudgeAvailabilityReaderPort, "listForTodos">;
  readonly clock: ClockPort;
}

export class ListFriendTodosUseCase {
  readonly #dependencies: GetFriendTodosDependencies;

  constructor(dependencies: GetFriendTodosDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(
    input: GetFriendTodosInput,
  ): Promise<CursorPage<FriendTodoListItemReadModel, number>> {
    const { userId, friendUserId } = input;
    const viewerId = UserId.reconstitute(userId);
    const friendId = UserId.reconstitute(friendUserId);

    if (
      input.startDate != null &&
      input.endDate != null &&
      Temporal.PlainDate.compare(input.startDate, input.endDate) > 0
    ) {
      throw invalidDateRange(input.startDate, input.endDate);
    }

    const isMutualFriend = await this.#dependencies.friendPort.isMutualFriend(viewerId, friendId);
    if (!isMutualFriend) {
      throw friendTodosForbidden(friendUserId);
    }

    const page = await this.#readPage(friendId, input);
    return {
      ...page,
      items: await this.#withNudgeAvailability(viewerId, page.items, input.timezone),
    };
  }

  async #readPage(
    friendId: UserId,
    input: GetFriendTodosInput,
  ): Promise<CursorPage<FriendTodoReadModel, number>> {
    const cursor = input.cursor;
    const size = clampPageSize(input.size);

    const pageKey = {
      ownerUserId: friendId,
      startDate: input.startDate?.toString() ?? "-",
      endDate: input.endDate?.toString() ?? "-",
      size,
    };
    // 첫 페이지만 캐시한다
    const cached =
      cursor == null ? await this.#dependencies.todoCache.readFriendTodosFirstPage(pageKey) : null;
    if (cached?.page != null) {
      return cached.page;
    }

    const repositoryQuery: ListFriendTodosParams = {
      friendUserId: friendId,
      cursor,
      size,
      startDate: input.startDate,
      endDate: input.endDate,
    };

    const rows =
      await this.#dependencies.todoReadRepository.listPublicTodosByUserId(repositoryQuery);

    const response = toCursorPage({ rows, size, toCursor: (todo) => todo.id });

    if (cached != null) {
      await this.#dependencies.todoCache.storeFriendTodosFirstPageIfCurrent(
        pageKey,
        cached.generation,
        response,
      );
    }

    return response;
  }

  // 캐시는 친구를 보는 모두가 함께 쓰므로 콕 상태는 페이지를 읽은 뒤에 보는 사람마다 붙인다
  async #withNudgeAvailability(
    viewerId: UserId,
    todos: readonly FriendTodoReadModel[],
    timezone: string,
  ): Promise<FriendTodoListItemReadModel[]> {
    const now = this.#dependencies.clock.now();
    const availabilities = await this.#dependencies.nudgeAvailabilityReader.listForTodos({
      senderId: viewerId,
      todos: todos.map((todo) => ({
        todoId: TodoId.reconstitute(todo.id),
        completed: todo.completed,
        startDate: Temporal.PlainDate.from(todo.startDate),
        endDate: todo.endDate == null ? null : Temporal.PlainDate.from(todo.endDate),
      })),
      today: localDateIn(now, timezone),
      now,
    });
    return zip(todos, availabilities).map(([todo, nudgeAvailability]) => ({
      ...todo,
      nudgeAvailability,
    }));
  }
}
