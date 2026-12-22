import { ErrorCode, type ErrorCodeType } from "@aido/api/errors";
import { sum } from "es-toolkit";

import { TodoCategoryLockKeys } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import type { RepeatSpec } from "#api/modules/planning/todo-series/planning-todo-series.public";
import type { AfterCommitTaskRegistryPort } from "#api/shared/application/ports/after-commit-task.registry.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { isBusinessRejection } from "#api/shared/application/utils/business-rejection";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoBatchRejectionReason } from "../../domain/todo-batch-admission.domain-service.js";
import { TodoBatchReceipt } from "../../domain/todo-batch-receipt.vo.js";
import { TodoBatchRequest } from "../../domain/todo-batch-request.vo.js";
import type { TodoId } from "../../domain/todo-id.vo.js";
import { TODO_BATCH_RECEIPT_RETENTION_DAYS } from "../../domain/todos.constants.js";
import type { TodoBatchDraft } from "../ports/staged-todo-batch-creator.port.js";
import type { CreateTodoData } from "../ports/staged-todo-creator.port.js";
import type { TodoBatchReceiptRepositoryPort } from "../ports/todo-batch-receipt.repository.port.js";
import type { TodoReadRepositoryPort } from "../ports/todo-read.repository.port.js";
import type { TodoReadModel } from "../read-models/todo.read-model.js";
import {
  createdTodoMissing,
  todoBatchLineRejected,
  todoBatchRequestMismatch,
} from "../todos.errors.js";
import { TodoLockKeys } from "../todos.lock-keys.js";
import type { PublishTodoBatchCreatedUseCase } from "./publish-todo-batch-created.use-case.js";
import type { ResolveTodoTimezoneUseCase } from "./resolve-todo-timezone.use-case.js";
import type { StageTodoBatchCreationUseCase } from "./stage-todo-batch-creation.use-case.js";
import type { WriteTodoSeriesUseCase } from "./write-todo-series.use-case.js";

/** 묶음의 한 줄. 할 일 하나를 만드는 입력과 같다 */
export type TodoBatchLine = Omit<CreateTodoData, "userId" | "timezone" | "usesLegacySeriesLimit">;

export interface CreateTodoBatchCommand {
  readonly userId: UserId;
  readonly requestId: string;
  readonly timezone: string | undefined;
  readonly lines: readonly TodoBatchLine[];
}

interface IndexedLine {
  readonly index: number;
  readonly line: TodoBatchLine;
}

interface LineOwner {
  readonly userId: UserId;
  readonly timezone: string;
}

/** 이어진 줄을 만든 결과. 반복 줄의 createdCount는 회차 수다 */
interface CreatedLines {
  readonly todoIds: readonly TodoId[];
  readonly createdCount: number;
}

interface CreateTodoBatchDependencies {
  readonly unitOfWork: UnitOfWorkPort;
  readonly mutationLock: MutationLockPort;
  readonly afterCommit: Pick<AfterCommitTaskRegistryPort, "register">;
  readonly receiptRepository: TodoBatchReceiptRepositoryPort;
  readonly stageBatch: Pick<StageTodoBatchCreationUseCase, "execute">;
  readonly writeSeries: Pick<WriteTodoSeriesUseCase, "execute">;
  readonly publishBatchCreated: Pick<PublishTodoBatchCreatedUseCase, "execute">;
  readonly todoReadRepository: Pick<TodoReadRepositoryPort, "listInIdOrder">;
  readonly timezoneResolver: Pick<ResolveTodoTimezoneUseCase, "execute">;
  readonly clock: ClockPort;
}

/**
 * 할 일 여러 개를 모두 만들거나 하나도 만들지 않는다. 잠금 → 접수 확인 → 줄 순서대로 만들기 → 접수 남기기가
 * 한 트랜잭션이라, 막힌 줄이 있으면 앱이 고친 묶음을 같은 requestId로 다시 보낼 수 있다.
 */
export class CreateTodoBatchUseCase {
  readonly #dependencies: CreateTodoBatchDependencies;

  constructor(dependencies: CreateTodoBatchDependencies) {
    this.#dependencies = dependencies;
  }

  /** 요청 줄 순서이고 반복 줄은 첫 회차다. 다시 받은 묶음이면 그 뒤 지운 할 일은 빠진다 */
  async execute(command: CreateTodoBatchCommand): Promise<readonly TodoReadModel[]> {
    const { unitOfWork, mutationLock, receiptRepository, todoReadRepository, timezoneResolver } =
      this.#dependencies;
    const { userId, lines } = command;
    const request = TodoBatchRequest.create({
      userId,
      requestId: command.requestId,
      canonicalBody: toCanonicalBody(lines),
    });
    const timezone = await timezoneResolver.execute(userId.value, command.timezone);

    return unitOfWork.run(async () => {
      await mutationLock.acquire([
        TodoCategoryLockKeys.userCategories(userId.value),
        TodoLockKeys.sortOrder(userId.value),
      ]);
      const receipt = await receiptRepository.findByRequest(userId, request);
      if (receipt != null && !receipt.isFor(request)) {
        throw todoBatchRequestMismatch();
      }
      const todoIds =
        receipt?.todoIds ?? (await this.#createOnce({ userId, timezone }, request, lines));
      return todoReadRepository.listInIdOrder(userId, todoIds);
    });
  }

  async #createOnce(
    owner: LineOwner,
    request: TodoBatchRequest,
    lines: readonly TodoBatchLine[],
  ): Promise<readonly TodoId[]> {
    const { receiptRepository, publishBatchCreated, afterCommit, clock } = this.#dependencies;
    const { userId } = owner;
    const created = await this.#createLines(owner, lines);
    const now = clock.now();
    await receiptRepository.deleteCreatedBefore(
      userId,
      now.subtract({ hours: 24 * TODO_BATCH_RECEIPT_RETENTION_DAYS }),
    );
    await receiptRepository.insert(
      TodoBatchReceipt.create({ userId, request, todoIds: created.todoIds, createdAt: now }),
    );
    // 줄마다 돌려받은 커밋 뒤 효과 대신 묶음에 한 번만 기록하고 캐시를 비운다
    afterCommit.register(() =>
      publishBatchCreated.execute({ userId, count: created.createdCount }),
    );
    return created.todoIds;
  }

  // 반복 줄 사이의 단일 줄은 모아서 한 번에 만든다. 줄 순서가 곧 목록 순서라 앞 줄을 먼저 만든다
  async #createLines(owner: LineOwner, lines: readonly TodoBatchLine[]): Promise<CreatedLines> {
    const created: CreatedLines[] = [];
    let singles: IndexedLine[] = [];
    for (const [index, line] of lines.entries()) {
      if (line.repeat == null) {
        singles.push({ index, line });
        continue;
      }
      created.push(await this.#createSingles(owner, singles));
      singles = [];
      created.push(await this.#createSeries(owner, { index, line }, line.repeat));
    }
    created.push(await this.#createSingles(owner, singles));
    return {
      todoIds: created.flatMap(({ todoIds }) => todoIds),
      createdCount: sum(created.map(({ createdCount }) => createdCount)),
    };
  }

  async #createSingles(owner: LineOwner, singles: readonly IndexedLine[]): Promise<CreatedLines> {
    if (singles.length === 0) {
      return { todoIds: [], createdCount: 0 };
    }
    const { outcomes } = await this.#dependencies.stageBatch.execute({
      ...owner,
      drafts: singles.map(toBatchDraft),
    });
    const todoIds = outcomes.map((outcome) => {
      if (outcome.kind === "rejected") {
        throw todoBatchLineRejected(Number(outcome.key), REJECTION_CODES[outcome.reason]);
      }
      return outcome.todoId;
    });
    return { todoIds, createdCount: todoIds.length };
  }

  async #createSeries(
    owner: LineOwner,
    { index, line }: IndexedLine,
    repeat: RepeatSpec,
  ): Promise<CreatedLines> {
    try {
      const { occurrenceIds } = await this.#dependencies.writeSeries.execute({
        data: { ...line, ...owner },
        repeat,
      });
      const firstOccurrenceId = occurrenceIds.at(0);
      if (firstOccurrenceId == null) {
        throw createdTodoMissing();
      }
      return { todoIds: [firstOccurrenceId], createdCount: occurrenceIds.length };
    } catch (error) {
      if (isBusinessRejection(error)) {
        throw todoBatchLineRejected(index, error.errorCode, error);
      }
      throw error;
    }
  }
}

const REJECTION_CODES = {
  CATEGORY_MISSING: ErrorCode.TODO_CATEGORY_0851,
  CAPACITY: ErrorCode.TODO_0811,
  INVALID: ErrorCode.SYS_0002,
} as const satisfies Record<TodoBatchRejectionReason, ErrorCodeType>;

function toBatchDraft({ index, line }: IndexedLine): TodoBatchDraft {
  return {
    key: String(index),
    categoryId: line.categoryId,
    title: line.title,
    startDate: line.startDate,
    endDate: line.endDate ?? null,
    scheduledLocalTime: line.scheduledTime ?? null,
    visibility: line.visibility ?? "PUBLIC",
    priority: line.priority,
    reminderMinutes: line.reminderMinutes,
    items: line.items,
  };
}

// 칸을 더하고 여기에 빠뜨리면 그 칸만 다른 재전송이 처음 결과를 받는다. 빠진 칸은 컴파일이 막는다
function toCanonicalBody(lines: readonly TodoBatchLine[]): string {
  return JSON.stringify(
    lines.map(
      (line) =>
        ({
          title: line.title,
          categoryId: line.categoryId.value,
          startDate: line.startDate.toString(),
          endDate: line.endDate?.toString() ?? null,
          scheduledTime: line.scheduledTime ?? null,
          isAllDay: line.isAllDay ?? null,
          priority: line.priority ?? null,
          reminderMinutes: line.reminderMinutes ?? null,
          visibility: line.visibility ?? null,
          items: line.items?.map((item) => item.title) ?? [],
          repeat: line.repeat ?? null,
        }) satisfies Record<keyof TodoBatchLine, unknown>,
    ),
  );
}
