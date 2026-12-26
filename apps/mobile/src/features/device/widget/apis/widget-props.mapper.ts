import { USER_PREFERENCE_DEFAULTS } from '@aido/api/vocabulary';
import { formatHHmmTime } from '@src/shared/date/format/date-format';
import { APP_LOCALES } from '@src/shared/i18n/app-locales';
import { sumBy, zip } from 'es-toolkit';
import { match } from 'ts-pattern';

import { WIDGET_BRAND_COLOR, WIDGET_CHECK_COLORS } from '../constants/widget.constants';
import {
  WidgetSnapshotDayPolicy,
  type WidgetSnapshotStatus,
} from '../domains/widget-snapshot.model';
import type { WidgetProps, WidgetTodoProps } from '../schemas/widget-props-payload.schema';
import type { StoredWidgetDay } from '../schemas/widget-snapshot-storage.schema';

const HEX_COLOR = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
/** 눈에 보이는 밝기에서 빨강·초록·파랑이 차지하는 몫(YIQ) */
const BRIGHTNESS_WEIGHTS = [0.299, 0.587, 0.114];
/** 이보다 밝은 도장에서는 흰 체크가 묻힌다(0~255) */
const LIGHT_STAMP_BRIGHTNESS = 186;

/** 쓰기 시점에 굽는 템플릿에서 수가 들어갈 자리 */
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

/** 위젯이 앱을 깨우는 기본 주소. 출시한 위젯이 쓰는 외부 계약이다 */
export function toWidgetOpenAppUrl(appScheme: string) {
  return `${appScheme}://feed?date=today`;
}

export function toWidgetProps(
  snapshot: StoredWidgetDay,
  state: WidgetSnapshotStatus,
  appScheme: string,
): WidgetProps {
  const { strings } = snapshot;
  const stateScreen = getWidgetStateScreenStrings(snapshot, state);
  const openAppUrl = toWidgetOpenAppUrl(appScheme);

  return {
    state,
    totalTodos: snapshot.totalTodos,
    completedTodos: snapshot.completedTodos,
    isComplete: WidgetSnapshotDayPolicy.isAllDone(snapshot),
    remaining: toWidgetRemaining(snapshot),
    topTodos: WidgetSnapshotDayPolicy.getTodosInOrder(snapshot).map((todo) =>
      toWidgetTodoProps(todo, snapshot, appScheme),
    ),
    openAppUrl,
    addTodoUrl: `${openAppUrl}&action=add-todo`,
    addTodoLabel: strings.addTodoLabel ?? strings.emptyCta,
    progressTitle: strings.progressTitle,
    allDoneLabel: strings.allDoneLabel,
    allDoneCta: strings.allDoneCta,
    stateTitle: stateScreen.title,
    stateCta: stateScreen.cta,
  };
}

function toWidgetTodoProps(
  todo: StoredWidgetDay['topTodos'][number],
  { locale, timeFormat = USER_PREFERENCE_DEFAULTS.TIME_FORMAT }: StoredWidgetDay,
  appScheme: string,
): WidgetTodoProps {
  const color = parseWidgetColor(todo.categoryColor) ?? WIDGET_BRAND_COLOR;

  return {
    id: todo.id,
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

/** 1.19.0까지 쓴 값에는 템플릿이 없어 수 옆에 위젯 제목을 둔다 */
function toWidgetRemaining(day: StoredWidgetDay): NonNullable<WidgetProps['remaining']> {
  const remaining = WidgetSnapshotDayPolicy.getRemaining(day);
  const count = remaining.isOverLimit ? `${remaining.count}+` : String(remaining.count);
  const template =
    day.strings.remainingTemplate ?? `${COUNT_PLACEHOLDER} ${day.strings.progressTitle}`;
  const [lead = '', tail = ''] = template.split(COUNT_PLACEHOLDER);

  return {
    lead: lead.trim(),
    count,
    tail: tail.trim(),
    label: template.replace(COUNT_PLACEHOLDER, count),
  };
}

function getWidgetStateScreenStrings(
  { strings }: StoredWidgetDay,
  status: WidgetSnapshotStatus,
): { title: string; cta: string } {
  return match(status)
    .with('loggedOut', () => ({ title: strings.loggedOutTitle, cta: strings.loggedOutCta }))
    .with('stale', () => ({ title: strings.staleTitle, cta: strings.staleCta }))
    .with('data', 'empty', () => ({ title: strings.emptyTitle, cta: strings.emptyCta }))
    .exhaustive();
}
