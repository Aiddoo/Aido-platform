import { sumBy, zip } from "es-toolkit";
import { match } from "ts-pattern";

import { todoCategoryNotFound } from "#api/modules/planning/todo-categories/application/todo-categories.errors";
import type { RepeatSpec } from "#api/modules/planning/todo-series/planning-todo-series.public";
import { isBusinessRejection } from "#api/shared/application/utils/business-rejection";
import type { ErrorCodedException } from "#api/shared/domain/exceptions/error-coded.exception";

import type { TodoBatchRejection } from "../../domain/todo-batch-admission.domain-service.js";
import type { TodoId } from "../../domain/todo-id.vo.js";
import type { TodoBatchDraft } from "../ports/staged-todo-batch-creator.port.js";
import type {
  RejectedTodoLine,
  StagedTodoLines,
  StageTodoLinesCommand,
  TodoBatchLine,
  TodoLinesStagerPort,
} from "../ports/todo-lines-stager.port.js";
import { categoryTodoLimitReached, createdTodoMissing, todoLineInvalid } from "../todos.errors.js";
import type { PublishTodoBatchCreatedUseCase } from "./publish-todo-batch-created.use-case.js";
import type { StageTodoBatchCreationUseCase } from "./stage-todo-batch-creation.use-case.js";
import type { WriteTodoSeriesUseCase } from "./write-todo-series.use-case.js";

type LineOwner = Pick<StageTodoLinesCommand, "userId" | "timezone">;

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

export class StageTodoLinesUseCase implements TodoLinesStagerPort {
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
