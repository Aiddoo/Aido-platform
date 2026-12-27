import {
  type DateFormatContext,
  formatClockTime,
  type TimeFormat,
} from '@src/shared/date/format/date-format';
import type { NudgeAvailability } from '@src/shared/domains/nudge-availability.model';
import { t } from '@src/shared/i18n';

/** 이미 보낸 콕을 눌렀을 때의 한 줄. 방금 보내 서버가 정한 시각을 아직 모르면 보냈다고만 말한다 */
export function formatSentNudgeMessage(
  { availableAt }: NudgeAvailability,
  {
    timeFormat,
    dateFormatContext,
  }: { timeFormat: TimeFormat; dateFormatContext: DateFormatContext },
): string {
  return availableAt == null
    ? t('todo:friendTodo.alreadyNudged')
    : t('todo:friendTodo.nudgeAgainAt', {
        time: formatClockTime(availableAt, timeFormat, dateFormatContext),
      });
}
