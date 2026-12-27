import type { ActionPlanSource } from "@aido/api/vocabulary";

import { fingerprintRequest } from "#api/modules/ai-assistance/ai-generations/ai-assistance-ai-generations.public";
import {
  MemoId,
  MemoLockKeys,
  type PlanMemoReadModel,
  type PlanMemoWriterPort,
} from "#api/modules/notes/memos/notes-memos.public";
import {
  TodoCategoryId,
  TodoCategoryLockKeys,
} from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import {
  TodoId,
  type TodoPlanReaderPort,
} from "#api/modules/planning/todos/planning-todos-queries.public";
import {
  type ResolveTodoTimezoneUseCase,
  type StageTodoLinesUseCase,
  TodoLockKeys,
  type TodoReadModel,
} from "#api/modules/planning/todos/planning-todos.public";
import type { AfterCommitTaskRegistryPort } from "#api/shared/application/ports/after-commit-task.registry.port";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { ActionPlan, type PlannedAction, type PlannedTodo } from "../../domain/action-plan.vo.js";
import { PlanApplication } from "../../domain/plan-application.aggregate.js";
import { planRequestMismatch, sourceMemoNotFound } from "../plan-applications.errors.js";
import { PlanApplicationLogEvent } from "../plan-applications.log-events.js";
import type { PlanApplicationRepositoryPort } from "../ports/plan-application.repository.port.js";
import type { PlanningContextReaderPort } from "../ports/planning-context.reader.port.js";

export interface ApplyActionPlanCommand {
  readonly userId: string;
  readonly timezone: string | undefined;
  readonly source: ActionPlanSource;
  /** source가 MEMO일 때의 원본 메모. 저장에 성공하면 지운다 */
  readonly sourceMemoId: number | undefined;
  readonly actions: readonly PlannedAction[];
  readonly idempotencyKey: string;
}

/** 저장했거나 앞서 저장한 계획의 결과. 그 뒤 사용자가 지운 할 일·메모는 빠진다 */
export interface AppliedActionPlan {
  readonly todos: readonly TodoReadModel[];
  readonly memo: PlanMemoReadModel | null;
}

interface ApplyActionPlanDependencies {
  readonly unitOfWork: Pick<UnitOfWorkPort, "run">;
  readonly mutationLock: Pick<MutationLockPort, "acquire">;
  readonly afterCommit: Pick<AfterCommitTaskRegistryPort, "register">;
  readonly planApplicationRepository: Pick<
    PlanApplicationRepositoryPort,
    "findByIdempotencyKey" | "save"
  >;
  readonly contextReader: Pick<PlanningContextReaderPort, "listOwnedCategoryIds">;
  readonly timezoneResolver: Pick<ResolveTodoTimezoneUseCase, "execute">;
  readonly stageTodoLines: Pick<StageTodoLinesUseCase, "execute">;
  readonly todoReader: Pick<TodoPlanReaderPort, "listByIds" | "listInIdOrder">;
  readonly memoWriter: Pick<PlanMemoWriterPort, "create" | "findById" | "delete">;
  readonly clock: ClockPort;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

type ApplyOutcome =
  | { readonly kind: "applied"; readonly applied: AppliedActionPlan }
  | { readonly kind: "replayed"; readonly application: PlanApplication };

/**
 * 사용자가 확인한 행동을 저장한다. 사용 횟수를 차감하지 않고 AI도 부르지 않는다. 한 UoW 안에서 사용자 잠금 →
 * 멱등 확인 → 카테고리 소유 확인 → 생성 순서로 실행해, 하나라도 실패하면 아무것도 남지 않고 앱은 고친 카드를
 * 그대로 다시 보낼 수 있다.
 */
export class ApplyActionPlanUseCase {
  readonly #dependencies: ApplyActionPlanDependencies;

  constructor(dependencies: ApplyActionPlanDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: ApplyActionPlanCommand): Promise<AppliedActionPlan> {
    const { unitOfWork, mutationLock, planApplicationRepository, contextReader, logger } =
      this.#dependencies;
    const { userId, source, sourceMemoId } = command;
    const owner = UserId.reconstitute(userId);
    const sourceMemo = sourceMemoId == null ? null : MemoId.reconstitute(sourceMemoId);
    const plan = ActionPlan.create(command.actions);
    const requestHash = fingerprintRequest(userId, {
      source,
      sourceMemoId,
      actions: command.actions,
    });

    const outcome = await unitOfWork.run<ApplyOutcome>(async () => {
      await mutationLock.acquire([
        ...(sourceMemo == null ? [] : [MemoLockKeys.memo(sourceMemo)]),
        MemoLockKeys.sortOrder(owner),
        TodoCategoryLockKeys.userCategories(userId),
        TodoLockKeys.sortOrder(userId),
      ]);
      const existing = await planApplicationRepository.findByIdempotencyKey(
        owner,
        command.idempotencyKey,
      );
      if (existing != null) {
        if (!existing.isSameRequest(requestHash)) {
          throw planRequestMismatch();
        }
        return { kind: "replayed", application: existing };
      }

      await this.#assertSourceMemoExists(owner, sourceMemo);
      plan.assertCategoriesOwned(await contextReader.listOwnedCategoryIds(owner));
      return { kind: "applied", applied: await this.#apply(plan, command, requestHash) };
    });

    const logFields = { userId, source, todoCount: plan.todos.length, hasMemo: plan.memo != null };
    if (outcome.kind === "applied") {
      logger.log({ event: PlanApplicationLogEvent.PLAN_APPLY_COMPLETED, ...logFields });
      return outcome.applied;
    }
    logger.log({ event: PlanApplicationLogEvent.PLAN_APPLY_REPLAYED, ...logFields });
    return this.#readApplied(outcome.application);
  }

  async #apply(
    plan: ActionPlan,
    command: ApplyActionPlanCommand,
    requestHash: string,
  ): Promise<AppliedActionPlan> {
    const { memoWriter, planApplicationRepository, clock } = this.#dependencies;
    const { source, sourceMemoId, idempotencyKey } = command;
    const owner = UserId.reconstitute(command.userId);
    const todos = await this.#createTodos(owner, plan, command.timezone);

    // 새 메모보다 먼저 지워 원본 메모가 개수 상한을 채우고 있어도 저장할 수 있게 한다.
    if (sourceMemoId != null) {
      await memoWriter.delete(MemoId.reconstitute(sourceMemoId), owner);
    }
    const { memoContent } = plan;
    const memo =
      memoContent == null ? null : await memoWriter.create({ userId: owner, content: memoContent });

    await planApplicationRepository.save(
      PlanApplication.create({
        userId: owner,
        idempotencyKey,
        requestHash,
        source,
        todoIds: todos.map((todo) => TodoId.reconstitute(todo.id)),
        memoId: memo == null ? null : MemoId.reconstitute(memo.id),
        now: clock.now(),
      }),
    );
    return { todos, memo };
  }

  async #createTodos(
    owner: UserId,
    plan: ActionPlan,
    requestedTimezone: string | undefined,
  ): Promise<readonly TodoReadModel[]> {
    if (plan.todos.length === 0) {
      return [];
    }
    const { timezoneResolver, stageTodoLines, todoReader, afterCommit } = this.#dependencies;
    const staged = await stageTodoLines.execute({
      userId: owner,
      timezone: await timezoneResolver.execute(owner.value, requestedTimezone),
      lines: plan.todos.map(toTodoLine),
    });
    // 할 일 하나를 만들 때와 같은 오류를 그대로 준다. 던져야 앞에서 만든 줄까지 되돌아간다
    if (staged.kind === "rejected") {
      throw staged.error;
    }
    afterCommit.register(staged.afterCommit);
    return todoReader.listInIdOrder(owner, staged.todoIds);
  }

  /** 메모를 할 일로 바꾸는 기존 흐름과 같게, 없거나 남의 메모면 만들기 전에 MEMO_2001로 거절한다. */
  async #assertSourceMemoExists(owner: UserId, memoId: MemoId | null): Promise<void> {
    if (memoId == null) {
      return;
    }
    const memo = await this.#dependencies.memoWriter.findById(memoId, owner);
    if (memo == null) {
      throw sourceMemoNotFound(memoId);
    }
  }

  /** 그 뒤 사용자가 지운 할 일·메모는 돌려주지 않는다. 다시 만들지도 않는다. */
  async #readApplied(application: PlanApplication): Promise<AppliedActionPlan> {
    const { todoReader, memoWriter } = this.#dependencies;
    const { memoId } = application;

    const todos = await todoReader.listByIds(application.userId, application.todoIds);
    const memo = memoId == null ? null : await memoWriter.findById(memoId, application.userId);
    return { todos, memo };
  }
}

function toTodoLine(todo: PlannedTodo) {
  return {
    title: todo.title,
    categoryId: TodoCategoryId.reconstitute(todo.categoryId),
    startDate: Temporal.PlainDate.from(todo.startDate),
    endDate: todo.endDate == null ? null : Temporal.PlainDate.from(todo.endDate),
    scheduledTime: todo.scheduledTime,
    visibility: todo.visibility ?? "PUBLIC",
    priority: todo.priority,
    reminderMinutes: todo.reminderMinutes,
    items: todo.items,
    repeat: todo.repeat,
  };
}
