import { ErrorCode } from "@aido/api/errors";
import { TODO_LIMITS } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import type { MaterializeTodoOccurrencesUseCase } from "#api/modules/planning/todo-series/application/use-cases/materialize-todo-occurrences.use-case";
import type { StartedTodoSeries } from "#api/modules/planning/todo-series/application/use-cases/publish-todo-series-started.use-case";
import {
  type TodoSeriesRepositoryPort,
  invalidRepeatRule,
  RepeatRule,
  type RepeatSpec,
  TodoSeries,
  TodoSeriesId,
  todoSeriesLimitReached,
} from "#api/modules/planning/todo-series/planning-todo-series.public";
import type { ClockPort } from "#api/shared/application/ports/clock.port";

import { TodoCategoryCapacity } from "../../../shared/domain/todo-category-capacity.vo.js";
import { TodoTitle } from "../../../shared/domain/todo-title.vo.js";
import type { TodoId } from "../../domain/todo-id.vo.js";
import { admitTodoSeries } from "../../domain/todo-series-admission.domain-service.js";
import type { CategoryOwnershipPort } from "../ports/category-ownership.port.js";
import type { ResolvedCreateTodoData } from "../ports/staged-todo-creator.port.js";
import type { TodoRepositoryPort } from "../ports/todo.repository.port.js";
import { recurringTodoCategoryLimitReached } from "../todos.errors.js";

export interface WriteTodoSeriesInput {
  readonly data: ResolvedCreateTodoData;
  readonly repeat: RepeatSpec;
}

export interface WrittenTodoSeries extends StartedTodoSeries {
  /** 만든 회차의 id. 날짜순이고 맨 앞이 첫 회차다 */
  readonly occurrenceIds: readonly TodoId[];
}

interface WriteTodoSeriesDependencies {
  readonly todoRepository: Pick<TodoRepositoryPort, "countCategoryUsage">;
  readonly todoSeriesRepository: Pick<TodoSeriesRepositoryPort, "countActiveByUserId" | "insert">;
  readonly occurrenceMaterializer: Pick<MaterializeTodoOccurrencesUseCase, "execute">;
  readonly categoryOwnership: Pick<CategoryOwnershipPort, "validateOwnership">;
  readonly clock: ClockPort;
}

/** 상한 확인 → 규칙 저장 → 회차를 한 번에 만든다. 활성 UoW와 생성 잠금 안에서 호출한다. */
export class WriteTodoSeriesUseCase {
  readonly #dependencies: WriteTodoSeriesDependencies;

  constructor(dependencies: WriteTodoSeriesDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(write: WriteTodoSeriesInput): Promise<WrittenTodoSeries> {
    const { data: input, repeat } = write;
    const { userId, categoryId } = input;
    if (input.endDate != null) {
      throw invalidRepeatRule("endDate");
    }
    const now = this.#dependencies.clock.now();
    // 옛 순서 그대로 규칙 → 제목 → 체크리스트 순으로 검증한다
    const rule = RepeatRule.create(repeat);
    const title = TodoTitle.create(input.title);
    const series = TodoSeries.create({
      id: TodoSeriesId.generate(),
      userId,
      categoryId: categoryId.value,
      title,
      priority: input.priority ?? "NONE",
      reminderMinutes: input.reminderMinutes ?? null,
      visibility: input.visibility ?? "PUBLIC",
      scheduledLocalTime: input.scheduledTime ?? null,
      timezone: input.timezone,
      rule,
      startDate: input.startDate,
      checklistTemplate: input.items ?? [],
      now,
    });
    series.assertWithinPastLimit(now);
    await this.#dependencies.categoryOwnership.validateOwnership(categoryId, userId);
    const activeCount = await this.#dependencies.todoSeriesRepository.countActiveByUserId(userId);
    const admission = admitTodoSeries({ activeCount, policy: input.seriesLimit });
    if (admission.kind === "rejected") {
      throw match(admission.errorCode)
        .with(ErrorCode.TODO_0813, () =>
          recurringTodoCategoryLimitReached(activeCount, admission.limit),
        )
        .with(ErrorCode.TODO_0842, () => todoSeriesLimitReached(admission.limit, activeCount))
        .exhaustive();
    }
    const activeInCategory = await this.#dependencies.todoRepository.countCategoryUsage(
      userId,
      categoryId,
    );
    if (TodoCategoryCapacity.create(activeInCategory).isFull()) {
      throw recurringTodoCategoryLimitReached(activeInCategory, TODO_LIMITS.MAX_PER_CATEGORY);
    }
    const drafts = series.planFirstRun(now);
    await this.#dependencies.todoSeriesRepository.insert(series);
    const occurrences = await this.#dependencies.occurrenceMaterializer.execute({
      series,
      drafts,
    });
    return {
      series,
      createdCount: occurrences.length,
      occurrenceIds: occurrences.map(({ todoId }) => todoId),
    };
  }
}
