import { formatHHmmTime } from '@src/shared/date/format/date-format';
import { APP_LOCALES } from '@src/shared/i18n/app-locales';
import { parseHexColor } from '@src/shared/utils/hex-color';
import { getInkColor } from '@src/shared/utils/ink-color';

import { WIDGET_BRAND_COLOR } from '../constants/widget.constants';
import { WidgetSnapshotDayPolicy } from '../domains/widget-snapshot-day.model';
import type { WidgetSnapshotStatus } from '../domains/widget-snapshot.model';
import type { WidgetDay } from '../schemas/widget-day-payload.schema';
import type { TodayWidgetProps, WidgetTodoProps } from '../schemas/widget-props-payload.schema';

/** 쓰기 시점에 굽는 문구에서 수가 들어갈 자리 */
const COUNT_PLACEHOLDER = '{count}';

// 세 자리부터는 제목과 시각의 자리를 밀어낸다
const REMAINING_COUNT_LIMIT = 99;

/** 할 일 시각은 벽시계 값이라 시간대와 상관없이 같은 글자다 */
const WALL_CLOCK_TIMEZONE = 'UTC';

/** 위젯 렌더러는 HEX 색만 그린다. 손상된 카테고리 색은 null이다 */
function parseWidgetColor(value: string): string | null {
  return parseHexColor(value) == null ? null : value;
}

/** 위젯이 앱을 여는 주소. 출시한 위젯이 쓰는 외부 계약이다 */
export function toWidgetLinks(appScheme: string, addTodoLabel: string) {
  const openAppUrl = `${appScheme}://feed?date=today`;
  return { openAppUrl, addTodo: { url: `${openAppUrl}&action=add-todo`, label: addTodoLabel } };
}

export function toTodayWidgetProps(
  day: WidgetDay,
  status: WidgetSnapshotStatus,
  appScheme: string,
): TodayWidgetProps {
  return {
    kind: 'today',
    notice: toTodayNotice(day, status),
    ...toWidgetLinks(appScheme, day.strings.addTodo),
    remaining: toRemaining(day),
    completedCount: day.completedTodos,
    totalCount: day.totalTodos,
    todos: WidgetSnapshotDayPolicy.getTodosInOrder(day).map((todo) =>
      toWidgetTodoProps(todo, day, appScheme),
    ),
  };
}

function toTodayNotice(day: WidgetDay, status: WidgetSnapshotStatus): TodayWidgetProps['notice'] {
  const kind = status === 'data' && WidgetSnapshotDayPolicy.isAllDone(day) ? 'allDone' : status;
  return kind === 'data' ? undefined : { kind, ...day.strings[kind] };
}

function toWidgetTodoProps(
  todo: WidgetDay['topTodos'][number],
  { locale, timeFormat }: WidgetDay,
  appScheme: string,
): WidgetTodoProps {
  const color = parseWidgetColor(todo.categoryColor) ?? WIDGET_BRAND_COLOR;

  return {
    title: todo.title,
    completed: todo.completed,
    color,
    checkColor: getInkColor(color),
    timeLabel:
      todo.scheduledLocalTime == null
        ? undefined
        : formatHHmmTime(todo.scheduledLocalTime, timeFormat, {
            locale: APP_LOCALES[locale].intlLocale,
            timezone: WALL_CLOCK_TIMEZONE,
          }),
    destination: `${appScheme}://todo/${todo.id}`,
  };
}

function toRemaining(day: WidgetDay): TodayWidgetProps['remaining'] {
  const remaining = WidgetSnapshotDayPolicy.getRemainingCount(day);
  const count = REMAINING_COUNT_LIMIT < remaining ? `${REMAINING_COUNT_LIMIT}+` : String(remaining);
  const [lead = '', tail = ''] = day.strings.remaining.split(COUNT_PLACEHOLDER);

  return {
    lead: lead.trim(),
    count,
    tail: tail.trim(),
    label: fillWidgetCount(day.strings.remaining, count),
    short: day.strings.remainingShort,
  };
}

export function fillWidgetCount(template: string, count: string): string {
  return template.replace(COUNT_PLACEHOLDER, count);
}
