import {
  type EntitlementReaderPort,
  premiumFeatureDenied,
} from "#api/modules/access/feature-grants/access-feature-grants.public";
import { NOTIFICATION_SCHEDULE } from "#api/modules/notification/reminders/notification-reminders.public";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { localDateIn, resolveDateBoundaryTimezone } from "#api/shared/domain/time/timezone-name";
import { Timezone } from "#api/shared/domain/time/timezone.vo";
import { toZonedInstant } from "#api/shared/domain/time/zoned-time";

import type { UserLocalePreferenceReaderPort } from "../../../ai-generations/application/ports/user-locale-preference.reader.port.js";
import {
  resolveFirstReport,
  supportsFirstReport,
} from "../../domain/first-report.domain-service.js";
import { type AiReportRepositoryPort } from "../ports/ai-report.repository.port.js";
import type { ReportStatusReadModel } from "../read-models/report-status.read-model.js";

const WEEKLY_READY_TIME = Temporal.PlainTime.from(NOTIFICATION_SCHEDULE.WEEKLY_REPORT);
const MONTHLY_READY_TIME = Temporal.PlainTime.from(NOTIFICATION_SCHEDULE.MONTHLY_REPORT);

interface GetReportStatusDependencies {
  readonly aiReportRepository: Pick<AiReportRepositoryPort, "findEarliestId" | "findLatest">;
  readonly entitlementReader: Pick<EntitlementReaderPort, "can">;
  readonly localePreferenceReader: Pick<UserLocalePreferenceReaderPort, "read">;
  readonly clock: ClockPort;
}

/** 리포트는 사용자 현지 월요일·1일 새벽에 만들어져 예정 시각도 사용자 시간대로 계산한다 */
export class GetReportStatusUseCase {
  readonly #dependencies: GetReportStatusDependencies;

  constructor(dependencies: GetReportStatusDependencies) {
    this.#dependencies = dependencies;
  }

  /** timezone은 X-Timezone 헤더이며, 없으면 디스패치와 같은 저장 시간대를 쓴다. */
  async execute(query: {
    readonly userId: string;
    readonly timezone: string | undefined;
    readonly appVersion: string | undefined;
  }): Promise<ReportStatusReadModel> {
    const { userId, timezone, appVersion } = query;
    const owner = UserId.reconstitute(userId);
    const isEntitled = await this.#dependencies.entitlementReader.can(owner, "AI_REPORT");
    if (!isEntitled && !supportsFirstReport(appVersion)) {
      throw premiumFeatureDenied("AI_REPORT");
    }

    const zone = timezone ?? (await this.#dependencies.localePreferenceReader.read(owner)).timezone;
    const now = this.#dependencies.clock.now();
    const reportTimezone = Timezone.reconstitute(resolveDateBoundaryTimezone(zone));
    // 달력 날짜를 먼저 정하고 각 경계를 다시 시간대에 적용해 DST offset을 반영한다.
    const localToday = localDateIn(now, zone);
    const readyAt = (date: Temporal.PlainDate, time: Temporal.PlainTime) =>
      toZonedInstant({ date, time, timezone: reportTimezone });
    const isBeforeReady = (date: Temporal.PlainDate, time: Temporal.PlainTime) =>
      Temporal.Instant.compare(now, readyAt(date, time)) < 0;

    const thisMonday = localToday.subtract({ days: localToday.dayOfWeek - 1 });
    const nextWeeklyDate = isBeforeReady(thisMonday, WEEKLY_READY_TIME)
      ? thisMonday
      : thisMonday.add({ weeks: 1 });
    const thisFirst = localToday.with({ day: 1 });
    const nextMonthlyDate = isBeforeReady(thisFirst, MONTHLY_READY_TIME)
      ? thisFirst
      : thisFirst.add({ months: 1 });

    const { aiReportRepository } = this.#dependencies;
    const [latestWeekly, latestMonthly, earliestId] = await Promise.all([
      isEntitled ? aiReportRepository.findLatest(owner, "WEEKLY") : null,
      isEntitled ? aiReportRepository.findLatest(owner, "MONTHLY") : null,
      aiReportRepository.findEarliestId(owner),
    ]);

    return {
      nextWeeklyAt: readyAt(nextWeeklyDate, WEEKLY_READY_TIME),
      nextMonthlyAt: readyAt(nextMonthlyDate, MONTHLY_READY_TIME),
      daysUntilWeekly: localToday.until(nextWeeklyDate).days,
      daysUntilMonthly: localToday.until(nextMonthlyDate).days,
      latestWeekly,
      latestMonthly,
      firstReport: resolveFirstReport(earliestId),
      localToday,
    };
  }
}
