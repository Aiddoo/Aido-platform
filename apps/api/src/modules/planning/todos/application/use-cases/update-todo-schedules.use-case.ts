import { ErrorCode, type ErrorCodeType } from "@aido/api/errors";
import { partition } from "es-toolkit";

import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { TodoId } from "../../domain/todo-id.vo.js";
import { TodoSchedule } from "../../domain/todo-schedule.vo.js";
import type { TodoCachePort } from "../ports/todo-cache.port.js";
import type { TodoRepositoryPort } from "../ports/todo.repository.port.js";
import { TodoLockKeys } from "../todos.lock-keys.js";
import { TodoLogEvent } from "../todos.log-events.js";
import type { ApplyTodoEventsUseCase } from "./apply-todo-events.use-case.js";
import type { ResolveTodoTimezoneUseCase } from "./resolve-todo-timezone.use-case.js";

export interface TodoScheduleChange {
  readonly todoId: number;
  readonly startDate: Temporal.PlainDate;
  readonly endDate: Temporal.PlainDate | null;
  /** HH:mm. null이면 종일이다. */
  readonly scheduledTime: string | null;
}

export interface UpdateTodoSchedulesInput {
  readonly userId: string;
  /** 할 일마다 하나다. 같은 할 일이 두 번 오는 요청은 계약이 거절한다. */
  readonly changes: readonly TodoScheduleChange[];
  /** 요청의 시간대. 없거나 잘못되면 저장된 사용자 시간대로 해석한다. */
  readonly timezone: string | undefined;
}

interface SkippedTodoSchedule {
  readonly todoId: number;
  readonly code: ErrorCodeType;
}

export interface UpdateTodoSchedulesResult {
  readonly movedTodoIds: number[];
  readonly skipped: SkippedTodoSchedule[];
}

interface UpdateTodoSchedulesDependencies {
  readonly todoRepository: Pick<TodoRepositoryPort, "lockManyByUserId" | "saveSchedules">;
  readonly unitOfWork: UnitOfWorkPort;
  readonly applyTodoEvents: Pick<ApplyTodoEventsUseCase, "execute">;
  readonly mutationLock: MutationLockPort;
  readonly clock: ClockPort;
  readonly timezoneResolver: Pick<ResolveTodoTimezoneUseCase, "execute">;
  readonly todoCache: Pick<TodoCachePort, "invalidateFriendTodos">;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

/** 여러 할 일의 일정을 한 트랜잭션으로 바꾼다. 찾지 못한 할 일은 건너뛰고 까닭과 함께 돌려준다. */
export class UpdateTodoSchedulesUseCase {
  readonly #dependencies: UpdateTodoSchedulesDependencies;

  constructor(dependencies: UpdateTodoSchedulesDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: UpdateTodoSchedulesInput): Promise<UpdateTodoSchedulesResult> {
    const { userId, changes } = input;
    const ownerId = UserId.reconstitute(userId);
    const timezone = await this.#dependencies.timezoneResolver.execute(ownerId, input.timezone);
    const schedules = new Map(
      changes.map((change) => [change.todoId, toTodoSchedule(change, timezone)] as const),
    );

    const foundTodoIds = await this.#dependencies.unitOfWork.run(async () => {
      // 할 일 잠금 여럿은 사용자 순서 잠금 아래에서만 함께 잡아 다른 묶음 수정과 교착하지 않는다
      await this.#dependencies.mutationLock.acquire([
        TodoLockKeys.sortOrder(userId),
        ...changes.map(({ todoId }) => TodoLockKeys.todo(todoId)),
      ]);
      const todos = await this.#dependencies.todoRepository.lockManyByUserId(
        ownerId,
        changes.map(({ todoId }) => TodoId.reconstitute(todoId)),
      );
      const now = this.#dependencies.clock.now();
      const rescheduled = todos.filter((todo) => {
        const schedule = schedules.get(todo.id.value);
        return schedule != null && todo.reschedule(schedule, now);
      });
      await this.#dependencies.todoRepository.saveSchedules(rescheduled);
      await this.#dependencies.applyTodoEvents.execute(
        rescheduled.flatMap((todo) => todo.pullDomainEvents()),
      );
      return new Set(todos.map((todo) => todo.id.value));
    });

    const [moved, missing] = partition(changes, ({ todoId }) => foundTodoIds.has(todoId));
    this.#dependencies.logger.log({
      event: TodoLogEvent.SCHEDULES_UPDATED,
      userId,
      movedCount: moved.length,
      skippedCount: missing.length,
    });

    await this.#dependencies.todoCache.invalidateFriendTodos(ownerId);

    return {
      movedTodoIds: moved.map(({ todoId }) => todoId),
      // 지운 것과 남의 것을 같은 코드로 답해 남의 할 일이 있는지 알려 주지 않는다
      skipped: missing.map(({ todoId }) => ({ todoId, code: ErrorCode.TODO_0801 })),
    };
  }
}

function toTodoSchedule(change: TodoScheduleChange, timezone: string): TodoSchedule {
  const { startDate, endDate, scheduledTime } = change;
  return TodoSchedule.create({
    startDate,
    endDate,
    scheduledLocalTime: scheduledTime,
    isAllDay: scheduledTime == null,
    timezone,
  });
}
