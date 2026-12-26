import { type Todo, TodoPolicy } from '@src/features/planning/todo/domains/todo.model';
import { formatTodoPeriod } from '@src/features/planning/todo/utils/todo-period.view-model';
import { formatRepeatSummary } from '@src/features/planning/todo/utils/todo-repeat-summary.view-model';
import type { DateKey } from '@src/shared/date/date-key';
import {
  type DateFormatContext,
  formatTimeOfDay,
  type TimeFormat,
} from '@src/shared/date/format/date-format';
import { toTimeOfDay } from '@src/shared/date/time-of-day';
import { t } from '@src/shared/i18n';
import { compact } from 'es-toolkit';

import type { AddingOrigin } from '../domains/quick-voice.model';

interface AddedTodosContext {
  todayKey: DateKey;
  timeFormat: TimeFormat;
  dateFormatContext: DateFormatContext;
}

/** "내일 오후 3:00", "매주 월요일 오전 9:00". 시각이 없으면 날짜만 말한다 */
function formatSpokenSchedule(
  todo: Todo,
  { todayKey, timeFormat, dateFormatContext }: AddedTodosContext,
): string {
  const isSingleDayRepeat = todo.repeat != null && todo.endDate == null;
  const dayLabel = isSingleDayRepeat
    ? formatRepeatSummary(todo.repeat, todayKey, dateFormatContext)
    : formatTodoPeriod(todo, todayKey, dateFormatContext);
  const localTime = TodoPolicy.findLocalTime(todo, dateFormatContext.timezone);
  const timeLabel =
    localTime == null
      ? null
      : formatTimeOfDay(toTimeOfDay(localTime), timeFormat, dateFormatContext);

  return compact([dayLabel, timeLabel]).join(' ');
}

/** 말로 적은 할 일을 알리는 한 줄. 하나면 언제 무엇인지, 여럿이면 몇 개인지 말한다 */
export function formatAddedTodos(
  { origin, todos }: { origin: AddingOrigin; todos: readonly Todo[] },
  context: AddedTodosContext,
): string {
  const [todo, ...others] = todos;
  if (todo == null || 0 < others.length) {
    return t('voice:added.several', { count: todos.length });
  }
  const schedule = formatSpokenSchedule(todo, context);
  return origin === 'whole'
    ? t('voice:added.whole', { schedule })
    : t('voice:added.one', { schedule, title: todo.title });
}
