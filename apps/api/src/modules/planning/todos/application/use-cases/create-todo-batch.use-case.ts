import { ErrorCode } from "@aido/api/errors";

import { TodoCategoryLockKeys } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import type { AfterCommitTaskRegistryPort } from "#api/shared/application/ports/after-commit-task.registry.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { isBusinessRejection } from "#api/shared/application/utils/business-rejection";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { TodoBatchReceipt } from "../../domain/todo-batch-receipt.vo.js";
import { TodoBatchRequest } from "../../domain/todo-batch-request.vo.js";
import type { TodoId } from "../../domain/todo-id.vo.js";
import { TODO_BATCH_RECEIPT_RETENTION_DAYS } from "../../domain/todos.constants.js";
import type { TodoBatchReceiptRepositoryPort } from "../ports/todo-batch-receipt.repository.port.js";
import type { TodoReadRepositoryPort } from "../ports/todo-read.repository.port.js";
import type { TodoReadModel } from "../read-models/todo.read-model.js";
import { todoBatchLineRejected, todoBatchRequestMismatch } from "../todos.errors.js";
import { TodoLockKeys } from "../todos.lock-keys.js";
import type { ResolveTodoTimezoneUseCase } from "./resolve-todo-timezone.use-case.js";
import type {
  StageTodoLinesCommand,
  StageTodoLinesUseCase,
  TodoBatchLine,
} from "./stage-todo-lines.use-case.js";

export interface CreateTodoBatchCommand {
  readonly userId: UserId;
  readonly requestId: string;
  readonly timezone: string | undefined;
  readonly lines: readonly TodoBatchLine[];
}

interface CreateTodoBatchDependencies {
  readonly unitOfWork: UnitOfWorkPort;
  readonly mutationLock: MutationLockPort;
  readonly afterCommit: Pick<AfterCommitTaskRegistryPort, "register">;
  readonly receiptRepository: TodoBatchReceiptRepositoryPort;
  readonly stageLines: Pick<StageTodoLinesUseCase, "execute">;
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
        receipt?.todoIds ?? (await this.#createOnce({ userId, timezone, lines }, request));
      return todoReadRepository.listInIdOrder(userId, todoIds);
    });
  }

  async #createOnce(
    command: StageTodoLinesCommand,
    request: TodoBatchRequest,
  ): Promise<readonly TodoId[]> {
    const { receiptRepository, stageLines, afterCommit, clock } = this.#dependencies;
    const { userId } = command;
    const staged = await stageLines.execute(command);
    if (staged.kind === "rejected") {
      const { index, error } = staged;
      const code = isBusinessRejection(error) ? error.errorCode : ErrorCode.SYS_0002;
      throw todoBatchLineRejected(index, code, error);
    }
    const { todoIds } = staged;
    const now = clock.now();
    await receiptRepository.deleteCreatedBefore(
      userId,
      now.subtract({ hours: 24 * TODO_BATCH_RECEIPT_RETENTION_DAYS }),
    );
    await receiptRepository.insert(
      TodoBatchReceipt.create({ userId, request, todoIds, createdAt: now }),
    );
    afterCommit.register(staged.afterCommit);
    return todoIds;
  }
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
