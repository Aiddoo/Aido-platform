import { formatHHmmTime } from '@src/shared/date/format/date-format';
import { APP_LOCALES } from '@src/shared/i18n/app-locales';
import { sumBy, zip } from 'es-toolkit';

import { WIDGET_BRAND_COLOR, WIDGET_CHECK_COLORS } from '../constants/widget.constants';
import {
  WidgetSnapshotDayPolicy,
  type WidgetSnapshotStatus,
} from '../domains/widget-snapshot.model';
import type { WidgetDay } from '../schemas/widget-day-payload.schema';
import type { TodayWidgetProps, WidgetTodoProps } from '../schemas/widget-props-payload.schema';

const HEX_COLOR = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
/** 눈에 보이는 밝기에서 빨강·초록·파랑이 차지하는 몫(YIQ) */
const BRIGHTNESS_WEIGHTS = [0.299, 0.587, 0.114];
/** 이보다 밝은 도장에서는 흰 체크가 묻힌다(0~255) */
const LIGHT_STAMP_BRIGHTNESS = 186;

/** 쓰기 시점에 굽는 문구에서 수가 들어갈 자리 */
const COUNT_PLACEHOLDER = '{count}';

/** 할 일 시각은 벽시계 값이라 시간대와 상관없이 같은 글자다 */
const WALL_CLOCK_TIMEZONE = 'UTC';

/** 위젯 렌더러는 HEX 색만 그린다. 손상된 카테고리 색은 null이다 */
function parseWidgetColor(value: string): string | null {
  return HEX_COLOR.test(value) ? value : null;
}

function getCheckColor(stampColor: string): string {
  const channels = HEX_COLOR.exec(stampColor)?.slice(1) ?? [];
  const brightness = sumBy(
    zip(channels, BRIGHTNESS_WEIGHTS),
    ([channel, weight]) => Number.parseInt(channel, 16) * weight,
  );
  return brightness < LIGHT_STAMP_BRIGHTNESS
    ? WIDGET_CHECK_COLORS.onDark
    : WIDGET_CHECK_COLORS.onLight;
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
    checkColor: getCheckColor(color),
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
  const remaining = WidgetSnapshotDayPolicy.getRemaining(day);
  const count = remaining.isOverLimit ? `${remaining.count}+` : String(remaining.count);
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
