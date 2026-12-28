import { currentJobSignal } from "#api/shared/application/job-cancellation";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { ExclusiveRunnerPort } from "#api/shared/application/ports/exclusive-runner.port";

import { REMINDER_LATE_LIMIT_MINUTES } from "../../../shared/domain/reminder-occurrence.domain-service.js";
import { groupTimezonesByLocalClock } from "../../domain/local-clock.domain-service.js";
import { REMINDER_LATE_SKIP_REASON } from "../../domain/notification-schedule.domain-service.js";
import type { TimezoneReminderRetry } from "../ports/timezone-reminder-enqueuer.port.js";
import { timezoneReminderSweepBusy } from "../reminders.errors.js";
import { ReminderLockKeys } from "../reminders.lock-keys.js";
import { ReminderLogEvent } from "../reminders.log-events.js";
import type { DispatchDueRemindersUseCase } from "./dispatch-due-reminders.use-case.js";

interface RetryTimezoneReminderGroupDependencies {
  readonly dueReminders: Pick<DispatchDueRemindersUseCase, "execute">;
  readonly exclusiveRunner: Pick<ExclusiveRunnerPort, "run">;
  readonly clock: Pick<ClockPort, "now">;
  readonly logger: Pick<ApplicationLoggerPort, "warn">;
}

export class RetryTimezoneReminderGroupUseCase {
  readonly #dependencies: RetryTimezoneReminderGroupDependencies;

  constructor(dependencies: RetryTimezoneReminderGroupDependencies) {
    this.#dependencies = dependencies;
  }

  async execute({ minute, timezones }: TimezoneReminderRetry): Promise<void> {
    const signal = currentJobSignal();
    signal?.throwIfAborted();
    const { clock, dueReminders, exclusiveRunner, logger } = this.#dependencies;
    const deadline = minute.add({ minutes: REMINDER_LATE_LIMIT_MINUTES });
    const skipIfExpired = () => {
      if (Temporal.Instant.compare(clock.now(), deadline) <= 0) {
        return false;
      }
      logger.warn({
        event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_MINUTES_SKIPPED,
        reason: REMINDER_LATE_SKIP_REASON,
        skippedMinutes: 1,
        timezones,
      });
      return true;
    };
    if (skipIfExpired()) {
      return;
    }

    // 고정 시각 알림의 일간 중복 확인은 DB 조회라 정기 sweep과 동시에 실행하면 두 번 갈 수 있다.
    const run = await exclusiveRunner.run(ReminderLockKeys.timezoneSweep(), async () => {
      signal?.throwIfAborted();
      if (skipIfExpired()) {
        return;
      }
      for (const group of groupTimezonesByLocalClock(minute, timezones)) {
        signal?.throwIfAborted();
        await dueReminders.execute(group);
      }
    });
    signal?.throwIfAborted();
    if (run.status === "held") {
      throw timezoneReminderSweepBusy();
    }
  }
}
