import { chunk, zip } from "es-toolkit";

import { currentJobSignal } from "#api/shared/application/job-cancellation";
import { minutesToSweep } from "#api/shared/application/minutes-to-sweep";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { ExclusiveRunnerPort } from "#api/shared/application/ports/exclusive-runner.port";
import type { OperationalAlertPort } from "#api/shared/application/ports/operational-alert.port";
import type { SweepCursorPort } from "#api/shared/application/ports/sweep-cursor.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { toErrorType } from "#api/shared/application/utils/error-message.util";

import { REMINDER_LATE_LIMIT_MINUTES } from "../../../shared/domain/reminder-occurrence.domain-service.js";
import { groupTimezonesByLocalClock } from "../../domain/local-clock.domain-service.js";
import { REMINDER_LATE_SKIP_REASON } from "../../domain/notification-schedule.domain-service.js";
import type { SchedulerPreferenceReaderPort } from "../ports/scheduler-preference.reader.port.js";
import type {
  TimezoneReminderEnqueuerPort,
  TimezoneReminderRetry,
} from "../ports/timezone-reminder-enqueuer.port.js";
import { ReminderAlerts } from "../reminders.alerts.js";
import { ReminderLockKeys } from "../reminders.lock-keys.js";
import { ReminderLogEvent } from "../reminders.log-events.js";
import type { DispatchDueRemindersUseCase } from "./dispatch-due-reminders.use-case.js";

// 스케줄 key와 따로 두는 커서 key. 바꾸면 따라잡기 기록을 잃는다
export const TIMEZONE_REMINDER_SWEEP_CURSOR_KEY = "tz-reminder-sweep";

// 잠금이 연결 하나를 쓰고 묶음 안에서도 여러 조회가 앱 풀을 함께 쓴다.
const MAX_CONCURRENT_TIMEZONE_GROUPS = 3;

interface SweepTimezoneRemindersDependencies {
  readonly preferenceReader: Pick<SchedulerPreferenceReaderPort, "listActiveTimezones">;
  readonly dueReminders: Pick<DispatchDueRemindersUseCase, "execute">;
  readonly enqueuer: Pick<TimezoneReminderEnqueuerPort, "enqueueRetries">;
  readonly unitOfWork: Pick<UnitOfWorkPort, "run">;
  readonly sweepCursor: Pick<SweepCursorPort, "findLastCompletedAt" | "markCompleted">;
  readonly exclusiveRunner: Pick<ExclusiveRunnerPort, "run">;
  readonly clock: Pick<ClockPort, "now">;
  readonly logger: Pick<ApplicationLoggerPort, "error" | "log" | "warn">;
  readonly alert: Pick<OperationalAlertPort, "raise">;
}

/**
 * 매분 현지 시각이 같은 활성 시간대 묶음마다 그때 보낼 알림을 보낸다.
 * 마지막으로 끝낸 분 다음부터 지금 분까지(최대 15분)를 차례로 처리해 worker가 멈춘 사이의 분도 보낸다.
 */
export class SweepTimezoneRemindersUseCase {
  readonly #dependencies: SweepTimezoneRemindersDependencies;

  constructor(dependencies: SweepTimezoneRemindersDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(enqueuedAt?: Temporal.Instant): Promise<void> {
    currentJobSignal()?.throwIfAborted();
    const { logger } = this.#dependencies;
    logger.log({ event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_SWEEP_STARTED });

    try {
      // 배포가 겹쳐 두 인스턴스가 같은 분을 돌면 고정 시각 알림이 두 번 갈 수 있다. 진 쪽은 건너뛰고 다음 실행이 커서로 따라잡는다
      const run = await this.#dependencies.exclusiveRunner.run(
        ReminderLockKeys.timezoneSweep(),
        () => this.#sweepPendingMinutes(enqueuedAt),
      );
      if (run.status === "held") {
        logger.log({
          event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_SWEEP_SKIPPED,
          reason: "sweep-in-progress",
        });
      }
    } catch (error) {
      currentJobSignal()?.throwIfAborted();
      logger.error({
        event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_SWEEP_FAILED,
        errorType: toErrorType(error),
      });
      throw error;
    }
  }

  async #sweepPendingMinutes(enqueuedAt?: Temporal.Instant): Promise<void> {
    const { logger, sweepCursor } = this.#dependencies;
    let lastCompletedAt = await sweepCursor.findLastCompletedAt(TIMEZONE_REMINDER_SWEEP_CURSOR_KEY);
    const now = this.#dependencies.clock.now();
    // 최초 작업이 실패한 뒤 다음 분 작업이 재시도보다 먼저 도착할 수 있다.
    if (lastCompletedAt == null && enqueuedAt != null) {
      const start = Temporal.Instant.compare(enqueuedAt, now) > 0 ? now : enqueuedAt;
      lastCompletedAt = start
        .round({ smallestUnit: "minute", roundingMode: "floor" })
        .subtract({ minutes: 1 });
      await sweepCursor.markCompleted(TIMEZONE_REMINDER_SWEEP_CURSOR_KEY, lastCompletedAt);
    }
    const minutes = minutesToSweep({
      lastCompletedAt,
      now,
      maxCatchUpMinutes: REMINDER_LATE_LIMIT_MINUTES,
    });
    const skippedMinutes = countSkippedMinutes(lastCompletedAt, minutes);
    // worker가 REMINDER_LATE_LIMIT_MINUTES(15분)보다 오래 멈춰 그보다 앞선 분의 정시 알림을 버렸다
    if (skippedMinutes > 0) {
      logger.warn({
        event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_MINUTES_SKIPPED,
        reason: REMINDER_LATE_SKIP_REASON,
        skippedMinutes,
      });
      this.#dependencies.alert.raise({
        ...ReminderAlerts.SWEEP_CATCH_UP_CAPPED,
        details: { skippedMinutes, maxCatchUpMinutes: REMINDER_LATE_LIMIT_MINUTES },
      });
    }

    if (minutes.length === 0) {
      return;
    }
    currentJobSignal()?.throwIfAborted();
    const timezones = await this.#dependencies.preferenceReader.listActiveTimezones();
    for (const minute of minutes) {
      currentJobSignal()?.throwIfAborted();
      const retries = await this.#sweepMinute(minute, timezones);
      await this.#completeMinute(minute, retries);
    }

    logger.log({
      event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_SWEEP_COMPLETED,
      timezoneCount: timezones.length,
      minuteCount: minutes.length,
    });
  }

  async #sweepMinute(
    minute: Temporal.Instant,
    timezones: readonly string[],
  ): Promise<TimezoneReminderRetry[]> {
    const groups = groupTimezonesByLocalClock(minute, timezones);
    const retries: TimezoneReminderRetry[] = [];
    const signal = currentJobSignal();
    for (const batch of chunk(groups, MAX_CONCURRENT_TIMEZONE_GROUPS)) {
      const results = await Promise.allSettled(
        batch.map(async (group) => {
          signal?.throwIfAborted();
          await this.#dependencies.dueReminders.execute(group);
        }),
      );
      signal?.throwIfAborted();
      for (const [group, result] of zip(batch, results)) {
        if (result.status === "rejected") {
          retries.push({ minute, timezones: group.timezones });
          this.#dependencies.logger.error({
            event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_TIMEZONE_FAILED,
            timezones: group.timezones,
            errorType: toErrorType(result.reason),
          });
        }
      }
    }
    return retries;
  }

  async #completeMinute(
    minute: Temporal.Instant,
    retries: readonly TimezoneReminderRetry[],
  ): Promise<void> {
    const { sweepCursor, enqueuer, unitOfWork } = this.#dependencies;
    const signal = currentJobSignal();
    signal?.throwIfAborted();
    if (retries.length === 0) {
      return sweepCursor.markCompleted(TIMEZONE_REMINDER_SWEEP_CURSOR_KEY, minute);
    }

    // 작업만 남으면 같은 분을 sweep과 재시도가 나눠 돌고, 커서만 남으면 실패한 묶음을 잃는다.
    await unitOfWork.run(async () => {
      signal?.throwIfAborted();
      await enqueuer.enqueueRetries(retries);
      signal?.throwIfAborted();
      await sweepCursor.markCompleted(TIMEZONE_REMINDER_SWEEP_CURSOR_KEY, minute);
      signal?.throwIfAborted();
    });
  }
}

// 마지막으로 끝낸 분과 이번에 처음 처리하는 분 사이에서 버린 분의 수
function countSkippedMinutes(
  lastCompletedAt: Temporal.Instant | null,
  minutes: readonly Temporal.Instant[],
): number {
  const [first] = minutes;
  if (lastCompletedAt == null || first == null) {
    return 0;
  }
  const last = lastCompletedAt.round({ smallestUnit: "minute", roundingMode: "floor" });
  return Math.max(0, last.until(first, { largestUnit: "minutes" }).minutes - 1);
}
