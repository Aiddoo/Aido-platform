import { addDaysToDateKey, type DateKey } from '@src/shared/date/date-key';
import {
  type DateFormatContext,
  formatYearAwareDateKeyLabel,
} from '@src/shared/date/format/date-format';
import {
  formatDateKeyCompactRange,
  formatRelativeDayLabel,
} from '@src/shared/date/format/date-labels';
import { t } from '@src/shared/i18n';

import type { Todo } from '../domains/todo.model';

/** 할 일 기간 한 줄. 하루면 오늘·내일 또는 날짜 하나, 여러 날이면 짧은 범위(10월 2일~5일)다 */
export function formatTodoPeriod(
  { startDate, endDate }: Pick<Todo, 'startDate' | 'endDate'>,
  todayKey: DateKey,
  context: DateFormatContext,
): string {
  if (endDate != null && endDate !== startDate) {
    return formatDateKeyCompactRange(startDate, endDate, todayKey, context);
  }
  return (
    formatRelativeDayLabel(startDate, todayKey, context) ??
    formatYearAwareDateKeyLabel(startDate, todayKey, context)
  );
}

/** 날짜를 옮긴 뒤 안내. "내일로 옮겼어요", "12월 22일로 옮겼어요" */
export function formatTodoMovedMessage(
  { startDate }: Pick<Todo, 'startDate'>,
  todayKey: DateKey,
  context: DateFormatContext,
): string {
  if (startDate === todayKey) {
    return t('todo:toast.movedToToday');
  }
  if (startDate === addDaysToDateKey(todayKey, 1)) {
    return t('todo:toast.movedToTomorrow');
  }
  return t('todo:toast.movedToDate', {
    date: formatYearAwareDateKeyLabel(startDate, todayKey, context),
  });
}
