import { zip } from "es-toolkit";

import { currentJobSignal } from "#api/shared/application/job-cancellation";
import { minutesToSweep } from "#api/shared/application/minutes-to-sweep";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { ExclusiveRunnerPort } from "#api/shared/application/ports/exclusive-runner.port";
import type { OperationalAlertPort } from "#api/shared/application/ports/operational-alert.port";
import type { SweepCursorPort } from "#api/shared/application/ports/sweep-cursor.port";
import { toErrorType } from "#api/shared/application/utils/error-message.util";

import { REMINDER_LATE_LIMIT_MINUTES } from "../../../shared/domain/reminder-occurrence.domain-service.js";
import { groupTimezonesByLocalClock } from "../../domain/local-clock.domain-service.js";
import { REMINDER_LATE_SKIP_REASON } from "../../domain/notification-schedule.domain-service.js";
import type { SchedulerPreferenceReaderPort } from "../ports/scheduler-preference.reader.port.js";
import { ReminderAlerts } from "../reminders.alerts.js";
import { ReminderLockKeys } from "../reminders.lock-keys.js";
import { ReminderLogEvent } from "../reminders.log-events.js";
import type { DispatchDueRemindersUseCase } from "./dispatch-due-reminders.use-case.js";

// 스케줄 key와 따로 두는 커서 key. 바꾸면 따라잡기 기록을 잃는다
export const TIMEZONE_REMINDER_SWEEP_CURSOR_KEY = "tz-reminder-sweep";

interface SweepTimezoneRemindersDependencies {
  readonly preferenceReader: Pick<SchedulerPreferenceReaderPort, "listActiveTimezones">;
  readonly dueReminders: Pick<DispatchDueRemindersUseCase, "execute">;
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

  async execute(): Promise<void> {
    const { logger } = this.#dependencies;
    logger.log({ event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_SWEEP_STARTED });

    try {
      // 배포가 겹쳐 두 인스턴스가 같은 분을 돌면 고정 시각 알림이 두 번 갈 수 있다. 진 쪽은 건너뛰고 다음 실행이 커서로 따라잡는다
      const run = await this.#dependencies.exclusiveRunner.run(
        ReminderLockKeys.timezoneSweep(),
        () => this.#sweepPendingMinutes(),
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
    }
  }

  async #sweepPendingMinutes(): Promise<void> {
    const { logger, sweepCursor } = this.#dependencies;
    const lastCompletedAt = await sweepCursor.findLastCompletedAt(
      TIMEZONE_REMINDER_SWEEP_CURSOR_KEY,
    );
    const minutes = minutesToSweep({
      lastCompletedAt,
      now: this.#dependencies.clock.now(),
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

    const timezones = await this.#dependencies.preferenceReader.listActiveTimezones();
    for (const minute of minutes) {
      currentJobSignal()?.throwIfAborted();
      await this.#sweepMinute(minute, timezones);
      // 분을 끝낸 뒤에만 옮겨 중간에 멈추면 그 분부터 다시 처리한다. 다시 보내는 사용자는 일간 중복 방지가 막는다
      await sweepCursor.markCompleted(TIMEZONE_REMINDER_SWEEP_CURSOR_KEY, minute);
    }

    logger.log({
      event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_SWEEP_COMPLETED,
      timezoneCount: timezones.length,
      minuteCount: minutes.length,
    });
  }

  async #sweepMinute(minute: Temporal.Instant, timezones: readonly string[]): Promise<void> {
    const groups = groupTimezonesByLocalClock(minute, timezones);
    const results = await Promise.allSettled(
      groups.map((timezoneContext) => this.#dependencies.dueReminders.execute(timezoneContext)),
    );
    currentJobSignal()?.throwIfAborted();
    for (const [group, result] of zip(groups, results)) {
      if (result.status === "rejected") {
        this.#dependencies.logger.error({
          event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_TIMEZONE_FAILED,
          timezones: group.timezones,
          errorType: toErrorType(result.reason),
        });
      }
    }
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
