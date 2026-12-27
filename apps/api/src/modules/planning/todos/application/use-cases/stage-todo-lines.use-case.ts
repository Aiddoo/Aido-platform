import { sumBy, zip } from "es-toolkit";
import { match } from "ts-pattern";

import { todoCategoryNotFound } from "#api/modules/planning/todo-categories/application/todo-categories.errors";
import type { RepeatSpec } from "#api/modules/planning/todo-series/planning-todo-series.public";
import type { AfterCommitTask } from "#api/shared/application/ports/after-commit-task.registry.port";
import { isBusinessRejection } from "#api/shared/application/utils/business-rejection";
import type { ErrorCodedException } from "#api/shared/domain/exceptions/error-coded.exception";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoBatchRejection } from "../../domain/todo-batch-admission.domain-service.js";
import type { TodoId } from "../../domain/todo-id.vo.js";
import type { TodoBatchDraft } from "../ports/staged-todo-batch-creator.port.js";
import type { CreateTodoData } from "../ports/staged-todo-creator.port.js";
import { categoryTodoLimitReached, createdTodoMissing, todoLineInvalid } from "../todos.errors.js";
import type { PublishTodoBatchCreatedUseCase } from "./publish-todo-batch-created.use-case.js";
import type { StageTodoBatchCreationUseCase } from "./stage-todo-batch-creation.use-case.js";
import type { WriteTodoSeriesUseCase } from "./write-todo-series.use-case.js";

/** 묶음의 한 줄. 할 일 하나를 만드는 입력과 같다 */
export type TodoBatchLine = Omit<CreateTodoData, "userId" | "timezone" | "usesLegacySeriesLimit">;

interface LineOwner {
  readonly userId: UserId;
  readonly timezone: string;
}

export interface StageTodoLinesCommand extends LineOwner {
  readonly lines: readonly TodoBatchLine[];
}

/** 막힌 첫 줄. error는 그 줄을 혼자 만들 때 나는 오류 그대로다 */
interface RejectedTodoLine {
  readonly kind: "rejected";
  readonly index: number;
  readonly error: ErrorCodedException;
}

export type StagedTodoLines =
  | {
      readonly kind: "staged";
      /** 줄 순서이고 반복 줄은 첫 회차다 */
      readonly todoIds: readonly TodoId[];
      readonly afterCommit: AfterCommitTask;
    }
  | RejectedTodoLine;

/** 이어진 줄을 만든 결과. 반복 줄의 createdCount는 회차 수다 */
interface CreatedLines {
  readonly kind: "created";
  readonly todoIds: readonly TodoId[];
  readonly createdCount: number;
}

interface IndexedLine {
  readonly index: number;
  readonly line: TodoBatchLine;
}

interface SeriesLine extends IndexedLine {
  readonly kind: "series";
  readonly repeat: RepeatSpec;
}

type LineRun = { readonly kind: "singles"; readonly lines: IndexedLine[] } | SeriesLine;

interface StageTodoLinesDependencies {
  readonly stageBatch: Pick<StageTodoBatchCreationUseCase, "execute">;
  readonly writeSeries: Pick<WriteTodoSeriesUseCase, "execute">;
  readonly publishBatchCreated: Pick<PublishTodoBatchCreatedUseCase, "execute">;
}

/**
 * 할 일 여러 줄을 줄 순서대로 만든다. 활성 UoW와 생성 잠금(todoCategory·todoSortOrder) 안에서 부른다.
 * 막힌 줄이 있으면 앞 줄은 이미 쓴 뒤라, 부르는 쪽이 자기 오류로 바꿔 던져 되돌려야 한다.
 */
export class StageTodoLinesUseCase {
  readonly #dependencies: StageTodoLinesDependencies;

  constructor(dependencies: StageTodoLinesDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: StageTodoLinesCommand): Promise<StagedTodoLines> {
    const { userId, timezone, lines } = command;
    const created: CreatedLines[] = [];
    for (const run of toLineRuns(lines)) {
      const result = await this.#createRun({ userId, timezone }, run);
      if (result.kind === "rejected") {
        return result;
      }
      created.push(result);
    }
    const count = sumBy(created, ({ createdCount }) => createdCount);
    return {
      kind: "staged",
      todoIds: created.flatMap(({ todoIds }) => todoIds),
      afterCommit: () => this.#dependencies.publishBatchCreated.execute({ userId, count }),
    };
  }

  #createRun(owner: LineOwner, run: LineRun): Promise<CreatedLines | RejectedTodoLine> {
    return run.kind === "series"
      ? this.#createSeries(owner, run)
      : this.#createSingles(owner, run.lines);
  }

  async #createSingles(
    owner: LineOwner,
    singles: readonly IndexedLine[],
  ): Promise<CreatedLines | RejectedTodoLine> {
    const { outcomes } = await this.#dependencies.stageBatch.execute({
      ...owner,
      drafts: singles.map(toBatchDraft),
    });
    const todoIds: TodoId[] = [];
    for (const [{ index, line }, outcome] of zip(singles, outcomes)) {
      if (outcome.kind === "rejected") {
        return { kind: "rejected", index, error: toLineError(line, outcome) };
      }
      todoIds.push(outcome.todoId);
    }
    return { kind: "created", todoIds, createdCount: todoIds.length };
  }

  async #createSeries(
    owner: LineOwner,
    { index, line, repeat }: SeriesLine,
  ): Promise<CreatedLines | RejectedTodoLine> {
    try {
      const { occurrenceIds } = await this.#dependencies.writeSeries.execute({
        data: { ...line, ...owner },
        repeat,
      });
      const firstOccurrenceId = occurrenceIds.at(0);
      if (firstOccurrenceId == null) {
        throw createdTodoMissing();
      }
      return { kind: "created", todoIds: [firstOccurrenceId], createdCount: occurrenceIds.length };
    } catch (error) {
      if (isBusinessRejection(error)) {
        return { kind: "rejected", index, error };
      }
      throw error;
    }
  }
}

// 반복 줄 사이의 단일 줄은 모아서 한 번에 만든다. 줄 순서가 곧 목록 순서라 앞 줄을 먼저 만든다
function toLineRuns(lines: readonly TodoBatchLine[]): LineRun[] {
  const runs: LineRun[] = [];
  for (const [index, line] of lines.entries()) {
    const previous = runs.at(-1);
    if (line.repeat != null) {
      runs.push({ kind: "series", index, line, repeat: line.repeat });
    } else if (previous?.kind === "singles") {
      previous.lines.push({ index, line });
    } else {
      runs.push({ kind: "singles", lines: [{ index, line }] });
    }
  }
  return runs;
}

function toLineError(line: TodoBatchLine, rejection: TodoBatchRejection): ErrorCodedException {
  return match(rejection)
    .with({ reason: "INVALID" }, ({ error }) =>
      error instanceof RangeError ? todoLineInvalid(error) : error,
    )
    .with({ reason: "CATEGORY_MISSING" }, () => todoCategoryNotFound(line.categoryId))
    .with({ reason: "CAPACITY" }, ({ activeCount }) => categoryTodoLimitReached(activeCount))
    .exhaustive();
}

function toBatchDraft({ index, line }: IndexedLine): TodoBatchDraft {
  return {
    key: String(index),
    categoryId: line.categoryId,
    title: line.title,
    startDate: line.startDate,
    endDate: line.endDate ?? null,
    scheduledLocalTime: line.scheduledTime ?? null,
    visibility: line.visibility ?? "PUBLIC",
    priority: line.priority ?? "NONE",
    reminderMinutes: line.reminderMinutes ?? null,
    items: line.items,
  };
}
