import { type Instant, instantSchema } from '@src/shared/date/instant';
import { calculateCalendarDaysLeft } from '@src/shared/date/zoned';
import { match } from 'ts-pattern';
import { z } from 'zod';

import type { ReportType } from './report.model';

/** 요금제와 상관없이 계정에 한 번 만드는 첫 리포트. 만들 수 있는지는 서버가 정한다 */
const firstReportSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('available') }),
  // 지난주에 할 일이 없었다. 이번 주에 적으면 다음 주에 만들 수 있다
  z.object({ state: z.literal('noTodosLastWeek') }),
  z.object({ state: z.literal('created'), reportId: z.number() }),
  // 기회는 썼지만 열어 볼 리포트를 모른다
  z.object({ state: z.literal('used') }),
]);

export const reportStatusSchema = z.object({
  nextWeeklyAt: instantSchema,
  nextMonthlyAt: instantSchema,
  firstReport: firstReportSchema,
});
export type ReportStatus = z.infer<typeof reportStatusSchema>;

export const ReportStatusPolicy = {
  getNextReportAt(status: ReportStatus, type: ReportType): Instant {
    return match(type)
      .with('WEEKLY', () => status.nextWeeklyAt)
      .with('MONTHLY', () => status.nextMonthlyAt)
      .exhaustive();
  },

  /** 서버가 준 도착 순간까지 남은 날(D-N)을 기기 달력으로 센다. 화면을 켜 둔 채 자정을 넘기면 하루 줄어든다 */
  getDaysUntilReport(
    status: ReportStatus,
    type: ReportType,
    { now, timezone }: { now: Instant; timezone: string },
  ): number {
    return calculateCalendarDaysLeft(this.getNextReportAt(status, type), now, timezone);
  },
};
