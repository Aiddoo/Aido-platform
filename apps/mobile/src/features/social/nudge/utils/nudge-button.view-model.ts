import {
  type DateFormatContext,
  formatClockTime,
  type TimeFormat,
} from '@src/shared/date/format/date-format';
import type { Instant } from '@src/shared/date/instant';
import { toDateKey } from '@src/shared/date/zoned';
import type { NudgeAvailability } from '@src/shared/domains/nudge-availability.model';
import { t } from '@src/shared/i18n';

/** 이미 보낸 콕을 눌렀을 때의 한 줄. 방금 보내 서버가 정한 시각을 아직 모르면 보냈다고만 말한다 */
export function formatSentNudgeMessage(
  { availableAt }: NudgeAvailability,
  {
    now,
    timeFormat,
    dateFormatContext,
  }: { now: Instant; timeFormat: TimeFormat; dateFormatContext: DateFormatContext },
): string {
  if (availableAt == null) {
    return t('todo:friendTodo.alreadyNudged');
  }
  const { timezone } = dateFormatContext;
  const time = formatClockTime(availableAt, timeFormat, dateFormatContext);

  // 다시 보내기까지 하루를 넘지 않아 오늘이 아니면 내일이다
  return toDateKey(availableAt, timezone) === toDateKey(now, timezone)
    ? t('todo:friendTodo.nudgeAgainAt', { time })
    : t('todo:friendTodo.nudgeAgainTomorrowAt', { time });
}
