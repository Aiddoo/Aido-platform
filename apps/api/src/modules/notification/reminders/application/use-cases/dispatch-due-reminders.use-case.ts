import { groupBy } from "es-toolkit";

import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import {
  FIRST_DAY_OF_MONTH,
  isWithinScheduleWindow,
  MONDAY,
  NOTIFICATION_SCHEDULE,
} from "../../domain/notification-schedule.domain-service.js";
import type { TimezoneReminderEnqueuerPort } from "../ports/timezone-reminder-enqueuer.port.js";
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

interface DispatchDueRemindersDependencies {
  readonly enqueuer: Pick<TimezoneReminderEnqueuerPort, "enqueueSocialDigest">;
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
}

/** 현지 시각이 같은 시간대 묶음 하나에 그 시:분에 맞는 알림을 차례로 보낸다. 하나가 실패하면 뒤 알림은 보내지 않는다 */
export class DispatchDueRemindersUseCase {
  readonly #dependencies: DispatchDueRemindersDependencies;

  constructor(dependencies: DispatchDueRemindersDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(timezoneContext: TimezoneContext): Promise<void> {
    // 아침·저녁·날씨는 사용자가 고른 시:분을 각 UseCase가 맞춘다
    await this.#dependencies.morningReminder.execute(timezoneContext);
    if (isWithinScheduleWindow(NOTIFICATION_SCHEDULE.ONBOARDING, timezoneContext)) {
      await this.#dependencies.onboarding.execute(timezoneContext);
    }
    await this.#dependencies.eveningReminder.execute(timezoneContext, (recipients) =>
      this.#enqueueSocialDigests(recipients, timezoneContext.today),
    );
    await this.#sendPeriodicSummaries(timezoneContext);
    if (isWithinScheduleWindow(NOTIFICATION_SCHEDULE.WINBACK, timezoneContext)) {
      await this.#dependencies.winback.execute(timezoneContext);
    }
    if (isWithinScheduleWindow(NOTIFICATION_SCHEDULE.NUDGE_SUGGEST, timezoneContext)) {
      await this.#dependencies.nudgeSuggest.execute(timezoneContext);
    }
    if (isWithinScheduleWindow(NOTIFICATION_SCHEDULE.LUNCH_NUDGE, timezoneContext)) {
      await this.#dependencies.lunchNudge.execute(timezoneContext);
    }
    if (isWithinScheduleWindow(NOTIFICATION_SCHEDULE.STREAK_AT_RISK, timezoneContext)) {
      await this.#dependencies.streakAtRisk.execute(timezoneContext);
    }
    await this.#dependencies.weatherMorning.execute(timezoneContext);
    await this.#dependencies.weatherEvening.execute(timezoneContext);
  }

  async #sendPeriodicSummaries(timezoneContext: TimezoneContext): Promise<void> {
    const isMonday = timezoneContext.dayOfWeek === MONDAY;

    // 매월 1일은 프리미엄 월간 리포트가 주간 리포트를 대신한다
    const isMonthlyReportTime =
      timezoneContext.today.day === FIRST_DAY_OF_MONTH &&
      isWithinScheduleWindow(NOTIFICATION_SCHEDULE.MONTHLY_REPORT, timezoneContext);
    if (isMonthlyReportTime) {
      await this.#dependencies.monthlyReport.execute(timezoneContext);
    } else if (
      isMonday &&
      isWithinScheduleWindow(NOTIFICATION_SCHEDULE.WEEKLY_REPORT, timezoneContext)
    ) {
      await this.#dependencies.weeklyReport.execute(timezoneContext);
    }

    // 무료 사용자에게만 간다. 구독 대상은 UseCase가 가른다
    if (
      isMonday &&
      isWithinScheduleWindow(NOTIFICATION_SCHEDULE.WEEKLY_ACHIEVEMENT, timezoneContext)
    ) {
      await this.#dependencies.weeklyAchievement.execute(timezoneContext);
    }
  }

  // 저녁 리마인더를 받은 사용자에게 90분 뒤 소셜 다이제스트를 보낸다. 큐 payload는 시간대 하나씩이다
  async #enqueueSocialDigests(
    eveningRecipients: readonly EveningReminderRecipient[],
    notificationDate: Temporal.PlainDate,
  ): Promise<void> {
    const recipientsByTimezone = groupBy(eveningRecipients, ({ timezone }) => timezone);
    for (const [timezone, recipients] of Object.entries(recipientsByTimezone)) {
      await this.#dependencies.enqueuer.enqueueSocialDigest({
        notificationDate,
        timezone,
        recipientUserIds: recipients.map(({ userId }) => UserId.reconstitute(userId)),
      });
    }
  }
}
