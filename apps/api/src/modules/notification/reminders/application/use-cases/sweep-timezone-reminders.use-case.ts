import { groupBy } from "es-toolkit";

import { minutesToSweep } from "#api/shared/application/minutes-to-sweep";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { ExclusiveRunnerPort } from "#api/shared/application/ports/exclusive-runner.port";
import type { OperationalAlertPort } from "#api/shared/application/ports/operational-alert.port";
import type { SweepCursorPort } from "#api/shared/application/ports/sweep-cursor.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { REMINDER_LATE_LIMIT_MINUTES } from "../../../shared/domain/reminder-occurrence.domain-service.js";
import {
  groupTimezonesByLocalClock,
  type TimezoneContext,
} from "../../domain/local-clock.domain-service.js";
import {
  FIRST_DAY_OF_MONTH,
  isWithinScheduleWindow,
  MONDAY,
  NOTIFICATION_SCHEDULE,
  REMINDER_LATE_SKIP_REASON,
} from "../../domain/notification-schedule.domain-service.js";
import type { SchedulerPreferenceReaderPort } from "../ports/scheduler-preference.reader.port.js";
import type { TimezoneReminderEnqueuerPort } from "../ports/timezone-reminder-enqueuer.port.js";
import { ReminderAlerts } from "../reminders.alerts.js";
import { ReminderLockKeys } from "../reminders.lock-keys.js";
import { ReminderLogEvent } from "../reminders.log-events.js";
import type {
  EveningReminderRecipient,
  SendEveningReminderUseCase,
} from "./send-evening-reminder.use-case.js";
import type { SendLunchNudgeUseCase } from "./send-lunch-nudge.use-case.js";
import type { SendMonthlyReportUseCase } from "./send-monthly-report.use-case.js";
import type { SendMorningReminderUseCase } from "./send-morning-reminder.use-case.js";
import type { SendNudgeSuggestUseCase } from "./send-nudge-suggest.use-case.js";
import type { SendOnboardingUseCase } from "./send-onboarding.use-case.js";
import type { SendStreakAtRiskUseCase } from "./send-streak-at-risk.use-case.js";
import type { SendWeatherEveningUseCase } from "./send-weather-evening.use-case.js";
import type { SendWeatherMorningUseCase } from "./send-weather-morning.use-case.js";
import type { SendWeeklyAchievementUseCase } from "./send-weekly-achievement.use-case.js";
import type { SendWeeklyReportUseCase } from "./send-weekly-report.use-case.js";
import type { SendWinbackUseCase } from "./send-winback.use-case.js";

// 스케줄 key와 따로 두는 커서 key. 바꾸면 따라잡기 기록을 잃는다
export const TIMEZONE_REMINDER_SWEEP_CURSOR_KEY = "tz-reminder-sweep";

interface SweepTimezoneRemindersDependencies {
  readonly preferenceReader: Pick<SchedulerPreferenceReaderPort, "listActiveTimezones">;
  readonly enqueuer: Pick<TimezoneReminderEnqueuerPort, "enqueueSocialDigest">;
  readonly sweepCursor: Pick<SweepCursorPort, "findLastCompletedAt" | "markCompleted">;
  readonly exclusiveRunner: Pick<ExclusiveRunnerPort, "run">;
  readonly clock: Pick<ClockPort, "now">;
  readonly morningReminder: Pick<SendMorningReminderUseCase, "execute">;
  readonly eveningReminder: Pick<SendEveningReminderUseCase, "execute">;
  readonly weeklyReport: Pick<SendWeeklyReportUseCase, "execute">;
  readonly monthlyReport: Pick<SendMonthlyReportUseCase, "execute">;
  readonly weeklyAchievement: Pick<SendWeeklyAchievementUseCase, "execute">;
  readonly winback: Pick<SendWinbackUseCase, "execute">;
  readonly nudgeSuggest: Pick<SendNudgeSuggestUseCase, "execute">;
  readonly lunchNudge: Pick<SendLunchNudgeUseCase, "execute">;
  readonly streakAtRisk: Pick<SendStreakAtRiskUseCase, "execute">;
  readonly onboarding: Pick<SendOnboardingUseCase, "execute">;
  readonly weatherMorning: Pick<SendWeatherMorningUseCase, "execute">;
  readonly weatherEvening: Pick<SendWeatherEveningUseCase, "execute">;
  readonly logger: Pick<ApplicationLoggerPort, "error" | "log" | "warn">;
  readonly alert: Pick<OperationalAlertPort, "raise">;
}

/**
 * 매분 현지 시각이 같은 활성 시간대 묶음마다 현지 시:분에 맞는 전략을 실행한다.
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
    } catch {
      logger.error({
        event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_SWEEP_FAILED,
        errorType: "sweep-execution",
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
      groups.map(async (timezoneContext) => this.#sweepGroup(timezoneContext)),
    );
    for (const [index, result] of results.entries()) {
      if (result.status === "rejected") {
        this.#dependencies.logger.error({
          event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_TIMEZONE_FAILED,
          timezones: groups[index]?.timezones ?? [],
          errorType: "strategy-execution",
        });
      }
    }
  }

  async #sweepGroup(timezoneContext: TimezoneContext): Promise<void> {
    const { dayOfWeek, today } = timezoneContext;

    await this.#dependencies.morningReminder.execute(timezoneContext);
    if (isWithinScheduleWindow(NOTIFICATION_SCHEDULE.ONBOARDING, timezoneContext)) {
      await this.#dependencies.onboarding.execute(timezoneContext);
    }
    await this.#dependencies.eveningReminder.execute(timezoneContext, (recipients) => {
      this.#enqueueSocialDigests(recipients);
    });

    // 11:30 요약 슬롯: 매월 1일은 프리미엄 월간 리포트가 주간 리포트를 대체한다.
    const isMonthlyReportTime =
      today.day === FIRST_DAY_OF_MONTH &&
      isWithinScheduleWindow(NOTIFICATION_SCHEDULE.MONTHLY_REPORT, timezoneContext);
    if (isMonthlyReportTime) {
      await this.#dependencies.monthlyReport.execute(timezoneContext);
    } else if (
      dayOfWeek === MONDAY &&
      isWithinScheduleWindow(NOTIFICATION_SCHEDULE.WEEKLY_REPORT, timezoneContext)
    ) {
      await this.#dependencies.weeklyReport.execute(timezoneContext);
    }

    // 월요일 11:30: 무료 사용자 주간 달성 요약 (전략 내부에서 구독 대상 분리)
    if (
      dayOfWeek === MONDAY &&
      isWithinScheduleWindow(NOTIFICATION_SCHEDULE.WEEKLY_ACHIEVEMENT, timezoneContext)
    ) {
      await this.#dependencies.weeklyAchievement.execute(timezoneContext);
    }
    if (isWithinScheduleWindow(NOTIFICATION_SCHEDULE.WINBACK, timezoneContext)) {
      await this.#dependencies.winback.execute(timezoneContext);
    }
    if (isWithinScheduleWindow(NOTIFICATION_SCHEDULE.NUDGE_SUGGEST, timezoneContext)) {
      await this.#dependencies.nudgeSuggest.execute(timezoneContext);
    }
    if (isWithinScheduleWindow(NOTIFICATION_SCHEDULE.LUNCH_NUDGE, timezoneContext)) {
      await this.#dependencies.lunchNudge.execute(timezoneContext);
    }
    // 야간 21:00 시작 전 마지막 넛지
    if (isWithinScheduleWindow(NOTIFICATION_SCHEDULE.STREAK_AT_RISK, timezoneContext)) {
      await this.#dependencies.streakAtRisk.execute(timezoneContext);
    }
    // 날씨 알림은 사용자가 고른 시:분을 전략 안에서 맞춘다
    await this.#dependencies.weatherMorning.execute(timezoneContext);
    await this.#dependencies.weatherEvening.execute(timezoneContext);
  }

  // 저녁 리마인더를 받은 사용자에게 90분 뒤 소셜 다이제스트를 보낸다. 큐 payload는 시간대 하나씩이다
  #enqueueSocialDigests(eveningRecipients: readonly EveningReminderRecipient[]): void {
    const recipientsByTimezone = groupBy(eveningRecipients, ({ timezone }) => timezone);
    for (const [timezone, recipients] of Object.entries(recipientsByTimezone)) {
      this.#dependencies.enqueuer.enqueueSocialDigest({
        timezone,
        recipientUserIds: recipients.map(({ userId }) => UserId.reconstitute(userId)),
      });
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
