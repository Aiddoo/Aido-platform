import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { addDaysToDateKey, type DateKey } from '@src/shared/date/date-key';
import {
  type DateFormatContext,
  formatYearAwareDateKeyLabel,
} from '@src/shared/date/format/date-format';
import { t } from '@src/shared/i18n';

/** 보던 날이 아닌 곳에 만든 뒤 어느 날에 생겼는지 알리는 글 */
export function formatTodoAddedMessage(
  { startDate }: Pick<Todo, 'startDate'>,
  todayKey: DateKey,
  context: DateFormatContext,
): string {
  if (startDate === todayKey) {
    return t('todo:toast.addedToday');
  }
  if (startDate === addDaysToDateKey(todayKey, 1)) {
    return t('todo:toast.addedTomorrow');
  }

  return t('todo:toast.addedOnDate', {
    date: formatYearAwareDateKeyLabel(startDate, todayKey, context),
  });
}
