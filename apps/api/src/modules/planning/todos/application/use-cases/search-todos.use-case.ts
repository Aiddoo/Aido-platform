import type { TodoSearchSort } from "@aido/api/vocabulary";

import type { CatchUpTodoSeriesUseCase } from "#api/modules/planning/todo-series/application/use-cases/catch-up-todo-series.use-case";
import {
  clampPageSize,
  type CursorPage,
  toMappedCursorPage,
} from "#api/shared/application/cursor-page";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import { TodoSearchTerm } from "../../domain/todo-search-term.vo.js";
import type { TodoReadRepositoryPort } from "../ports/todo-read.repository.port.js";
import type { TodoSearchReaderPort } from "../ports/todo-search.reader.port.js";
import type { TodoReadModel } from "../read-models/todo.read-model.js";
import type { ResolveTodoTimezoneUseCase } from "./resolve-todo-timezone.use-case.js";

export interface SearchTodosInput {
  readonly userId: string;
  readonly term: string;
  readonly timezone: string | undefined;
  readonly sort: TodoSearchSort;
  readonly cursor?: number;
  readonly size?: number;
}

interface SearchTodosDependencies {
  readonly searchReader: TodoSearchReaderPort;
  readonly todoReadRepository: Pick<TodoReadRepositoryPort, "listInIdOrder">;
  readonly seriesCatchUp: Pick<CatchUpTodoSeriesUseCase, "execute">;
  readonly timezoneResolver: Pick<ResolveTodoTimezoneUseCase, "execute">;
  readonly clock: ClockPort;
}

export class SearchTodosUseCase {
  readonly #dependencies: SearchTodosDependencies;

  constructor(dependencies: SearchTodosDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: SearchTodosInput): Promise<CursorPage<TodoReadModel, number>> {
    const { searchReader, todoReadRepository, seriesCatchUp, timezoneResolver, clock } =
      this.#dependencies;
    const term = TodoSearchTerm.create(input.term);
    const userId = UserId.reconstitute(input.userId);
    const size = clampPageSize(input.size);

    // 오래 쉰 사용자의 반복도 오늘 이후 회차로 보이게 목록 조회처럼 먼저 채운다
    await seriesCatchUp.execute(input.userId);
    const timezone = await timezoneResolver.execute(input.userId, input.timezone);

    const ids = await searchReader.search({
      userId,
      term,
      today: localDateIn(clock.now(), timezone),
      sort: input.sort,
      cursor: input.cursor,
      limit: size + 1,
    });
    return toMappedCursorPage({
      rows: ids,
      size,
      toCursor: (todoId) => todoId.value,
      toItems: (todoIds) => todoReadRepository.listInIdOrder(userId, todoIds),
    });
  }
}
