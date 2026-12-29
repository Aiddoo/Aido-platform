import type { UserTimezoneReaderPort } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import { TodoCategoryLockKeys } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import type { TodoSeriesRepositoryPort } from "#api/modules/planning/todo-series/planning-todo-series.public";
import { currentJobSignal } from "#api/shared/application/job-cancellation";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { resolveWallClockTimezone } from "#api/shared/domain/time/timezone-name";

import { resolveScheduledInstant } from "../../../shared/domain/todo-calendar.domain-service.js";
import type { TodoId } from "../../domain/todo-id.vo.js";
import type { TodoCachePort } from "../ports/todo-cache.port.js";
import type { TodoReminderSchedulerPort } from "../ports/todo-reminder-scheduler.port.js";
import type { RebaseCandidate, TodoRepositoryPort } from "../ports/todo.repository.port.js";
import { TodoLockKeys } from "../todos.lock-keys.js";
import { TodoLogEvent } from "../todos.log-events.js";

const TODO_TIMEZONE_REBASE_BUDGET = {
  /** 한 트랜잭션에 잡는 할 일 수. 사용자 잠금을 짧게 쥐어 앱 요청을 오래 막지 않는다. */
  BATCH_SIZE: 500,
} as const;

export interface RebaseTodoTimezoneInput {
  readonly userId: string;
}

type RebaseTodoTimezoneOutcome = "COMPLETED" | "NO_PREFERENCE" | "SUPERSEDED";

export interface RebaseTodoTimezoneResult {
  readonly outcome: RebaseTodoTimezoneOutcome;
  readonly scannedCount: number;
  readonly rebasedCount: number;
  readonly seriesCount: number;
}

interface RebaseTodoTimezoneDependencies {
  readonly todoRepository: Pick<
    TodoRepositoryPort,
    "lockRebaseCandidates" | "updateRebasedInstants"
  >;
  readonly seriesRepository: Pick<TodoSeriesRepositoryPort, "updateTimezoneByUserId">;
  readonly ownerTimezone: Pick<UserTimezoneReaderPort, "findStoredTimezone">;
  readonly todoReminder: Pick<TodoReminderSchedulerPort, "cancelReminders" | "scheduleReminders">;
  readonly todoCache: Pick<TodoCachePort, "invalidateFriendTodos">;
  readonly unitOfWork: UnitOfWorkPort;
  readonly mutationLock: MutationLockPort;
  readonly clock: ClockPort;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
  readonly batchSize?: number;
}

/**
 * 시간대가 바뀐 사용자의 시간 있는 모든 할 일을 벽시계에서 다시 계산한다. 순간은 언제나
 * `날짜 + 벽시계 + 사용자 현재 시간대`이고 완료했거나 지난 할 일도 예외가 아니다. 알림은 완료 전이고
 * 앞으로 울릴 회차만 다시 잡는다.
 *
 * 벽시계에서 계산하므로 몇 번을 돌아도 결과가 같고, 순간이 그대로인 행은 쓰지 않는다.
 * pg-boss는 at-least-once라 중간 실패 뒤 재시도도 남은 행만 바꾼다. 묶음마다 최신 시간대를 다시 읽어
 * 시간대가 또 바뀌었으면 멈춘다. 그 변경이 등록한 다음 작업이 끝까지 다시 계산한다.
 */
export class RebaseTodoTimezoneUseCase {
  readonly #dependencies: RebaseTodoTimezoneDependencies;

  constructor(dependencies: RebaseTodoTimezoneDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: RebaseTodoTimezoneInput): Promise<RebaseTodoTimezoneResult> {
    const { userId } = input;
    const ownerId = UserId.reconstitute(userId);
    const startedAt = performance.now();
    const preparation = await this.#dependencies.unitOfWork.run(async () => {
      const timezone = await this.#lockAndReadTimezone(ownerId);
      if (timezone == null) {
        return null;
      }
      // 다음 회차가 새 시간대로 만들어지도록 규칙부터 저장한다.
      const seriesCount = await this.#dependencies.seriesRepository.updateTimezoneByUserId(
        ownerId,
        timezone,
      );
      return { timezone, seriesCount };
    });
    const result: RebaseTodoTimezoneResult =
      preparation == null
        ? { ...EMPTY_RESULT, outcome: "NO_PREFERENCE" }
        : await this.#rebase(ownerId, preparation);
    this.#dependencies.logger.log({
      event: TodoLogEvent.TIMEZONE_REBASED,
      userId,
      timezone: preparation?.timezone ?? null,
      durationMs: performance.now() - startedAt,
      ...result,
    });
    return result;
  }

  async #rebase(
    ownerId: UserId,
    { timezone, seriesCount }: { readonly timezone: string; readonly seriesCount: number },
  ): Promise<RebaseTodoTimezoneResult> {
    const { unitOfWork, todoCache } = this.#dependencies;
    const batchSize = this.#dependencies.batchSize ?? TODO_TIMEZONE_REBASE_BUDGET.BATCH_SIZE;
    let afterId: TodoId | null = null;
    let scannedCount = 0;
    let rebasedCount = 0;
    for (;;) {
      currentJobSignal()?.throwIfAborted();
      const batch: RebasedBatch = await unitOfWork.run(() =>
        this.#rebaseBatch(ownerId, timezone, { afterId, limit: batchSize }),
      );
      if (batch.superseded) {
        return { outcome: "SUPERSEDED", seriesCount, scannedCount, rebasedCount };
      }
      // 다음 묶음이 실패하더라도 이미 커밋한 시각을 친구 목록에서 볼 수 있어야 한다.
      if (batch.rebasedCount > 0) {
        await todoCache.invalidateFriendTodos(ownerId);
      }
      scannedCount += batch.scannedCount;
      rebasedCount += batch.rebasedCount;
      afterId = batch.lastId;
      if (batch.scannedCount < batchSize) {
        return { outcome: "COMPLETED", seriesCount, scannedCount, rebasedCount };
      }
    }
  }

  async #rebaseBatch(
    ownerId: UserId,
    timezone: string,
    page: { readonly afterId: TodoId | null; readonly limit: number },
  ): Promise<RebasedBatch> {
    const { afterId, limit } = page;
    const { todoRepository, todoReminder } = this.#dependencies;
    if ((await this.#lockAndReadTimezone(ownerId)) !== timezone) {
      return { ...EMPTY_BATCH, superseded: true };
    }
    const candidates = await todoRepository.lockRebaseCandidates({
      userId: ownerId,
      afterId,
      limit,
    });
    const rebased = candidates.flatMap((candidate) => rebaseInstant(candidate, timezone));
    await todoRepository.updateRebasedInstants(rebased);
    const now = this.#dependencies.clock.now();
    const reminders = rebased.filter((row) => hasPendingReminder(row, now));
    // 행과 함께 커밋한다. 실패하면 행도 그대로라 재시도가 같은 행을 다시 본다.
    await todoReminder.cancelReminders(reminders.map(({ todoId }) => todoId));
    await todoReminder.scheduleReminders(
      reminders.map(({ todoId, scheduledTime, reminderMinutes }) => ({
        todoId,
        scheduledTime,
        userId: ownerId,
        reminderMinutes,
      })),
    );
    return {
      superseded: false,
      scannedCount: candidates.length,
      rebasedCount: rebased.length,
      lastId: candidates.at(-1)?.todoId ?? afterId,
    };
  }

  /** 카테고리 삭제·회차 채우기·이후 모두 수정과 같은 순서(사용자 잠금 → 규칙 행 → 할 일 행)다. */
  async #lockAndReadTimezone(ownerId: UserId): Promise<string | null> {
    await this.#dependencies.mutationLock.acquire([
      TodoCategoryLockKeys.userCategories(ownerId.value),
      TodoLockKeys.sortOrder(ownerId.value),
    ]);
    const stored = await this.#dependencies.ownerTimezone.findStoredTimezone(ownerId);
    return stored == null ? null : resolveWallClockTimezone(stored);
  }
}

interface RebasedBatch {
  readonly superseded: boolean;
  readonly scannedCount: number;
  readonly rebasedCount: number;
  readonly lastId: TodoId | null;
}

const EMPTY_BATCH: RebasedBatch = {
  superseded: false,
  scannedCount: 0,
  rebasedCount: 0,
  lastId: null,
};

const EMPTY_RESULT = { scannedCount: 0, rebasedCount: 0, seriesCount: 0 } as const;

/** 순간이 그대로면(이름만 다른 같은 시각) 쓰기와 재예약을 하지 않는다. */
function rebaseInstant(candidate: RebaseCandidate, timezone: string) {
  const { todoId, startDate, scheduledLocalTime, scheduledTime, completed } = candidate;
  const next = resolveScheduledInstant(startDate.toString(), scheduledLocalTime, timezone);
  if (next == null || next.equals(scheduledTime)) {
    return [];
  }
  return [
    {
      todoId,
      scheduledTime: next,
      previousTime: scheduledTime,
      reminderMinutes: candidate.reminderMinutes,
      completed,
    },
  ];
}

/** 완료 전이고 옛 시각이나 새 시각이 앞으로일 때만 지울 예약이나 새 예약이 있다. 지난 이력은 예약을 건드리지 않는다. */
function hasPendingReminder(
  row: {
    readonly scheduledTime: Temporal.Instant;
    readonly previousTime: Temporal.Instant;
    readonly completed: boolean;
  },
  now: Temporal.Instant,
): boolean {
  return (
    !row.completed &&
    (Temporal.Instant.compare(row.scheduledTime, now) > 0 ||
      Temporal.Instant.compare(row.previousTime, now) > 0)
  );
}
