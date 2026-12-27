import { getYearMonths, type YearMonth } from '@src/shared/date/calendar-year';
import {
  type DateKey,
  getMonthStartDateKey,
  getYearStartDateKey,
  isSameYearDateKey,
} from '@src/shared/date/date-key';
import { formatDateKeyLabel } from '@src/shared/date/format/date-format';
import { clamp } from 'es-toolkit';

import { toWidgetLinks } from '../apis/today-widget-props.mapper';
import type { WidgetSnapshotStatus } from '../domains/widget-snapshot.model';
import type { WidgetDay } from '../schemas/widget-day-payload.schema';
import type { YearDotTone, YearWidgetProps } from '../schemas/widget-props-payload.schema';
import { getDateLabelContext } from './calendar-widget.view-model';

/** 가로로 긴 위젯은 이번 달로 끝나는 여섯 달을 보인다 */
const RECENT_MONTH_COUNT = 6;

/** 한 달의 날 가운데 색이 같은 것. 그 달 첫 주의 첫 칸부터 센 자리다 */
interface YearDotLayer {
  tone: YearDotTone;
  cells: readonly number[];
}

/** 점은 한 달에 서른 개라 위젯이 하나씩 그리지 못한다. 색마다 한 장으로 그린 주소(uri)는 서비스가 넣는다 */
export type YearWidgetView = Omit<YearWidgetProps, 'months'> & {
  months: (Omit<YearWidgetProps['months'][number], 'dots'> & { layers: YearDotLayer[] })[];
};

/** 그날은 방금 받은 요약이 한 해 조회보다 새것이라 요약으로 정한다 */
export function getWidgetYearCompleteDates(
  summary: { date: DateKey; isComplete: boolean },
  completeDates: readonly DateKey[],
): DateKey[] {
  const otherDates = completeDates.filter(
    (date) => date !== summary.date && isSameYearDateKey(date, summary.date),
  );
  return summary.isComplete ? [...otherDates, summary.date] : otherDates;
}

/** 올해 위젯. 한 해 기록을 받지 못했으면 덜 센 수를 보이지 않도록 null이다 */
export function getYearWidgetView(
  day: WidgetDay,
  status: WidgetSnapshotStatus,
  appScheme: string,
): YearWidgetView | null {
  const { strings, yearCompleteDates } = day;
  const { openAppUrl } = toWidgetLinks(appScheme, strings.addTodo);
  const base = {
    kind: 'year',
    openAppUrl,
    countLabel: '',
    caption: '',
    recentMonthIndex: 0,
  } as const;

  if (status === 'loggedOut' || status === 'stale') {
    return { ...base, notice: { kind: status, ...strings[status] }, months: [] };
  }
  if (yearCompleteDates == null) {
    return null;
  }

  const completeDates = new Set(yearCompleteDates);
  const context = getDateLabelContext(day);
  const months = getYearMonths(getYearStartDateKey(day.date), day.date);
  const currentMonthIndex = months.findIndex(({ period }) => period === 'current');

  return {
    ...base,
    countLabel: strings.year.count,
    caption: strings.year.caption,
    months: months.map((month) => ({
      label: formatDateKeyLabel(month.monthKey, 'month', context),
      isCurrent: month.monthKey === getMonthStartDateKey(day.date),
      layers: getDotLayers(month, completeDates),
    })),
    recentMonthIndex: clamp(
      currentMonthIndex - (RECENT_MONTH_COUNT - 1),
      0,
      months.length - RECENT_MONTH_COUNT,
    ),
  };
}

/** 오늘은 고리로 두르고, 다 했으면 그 안을 채운다 */
function getDotLayers({ days }: YearMonth, completeDates: ReadonlySet<DateKey>): YearDotLayer[] {
  const isComplete = ({ dateKey }: YearMonth['days'][number]) => completeDates.has(dateKey);
  const layers = [
    { tone: 'past', days: days.filter((day) => day.period === 'past' && !isComplete(day)) },
    { tone: 'upcoming', days: days.filter((day) => day.period === 'upcoming') },
    { tone: 'complete', days: days.filter((day) => day.period !== 'upcoming' && isComplete(day)) },
    { tone: 'today', days: days.filter((day) => day.period === 'current') },
  ] as const;

  return layers
    .filter((layer) => layer.days.length > 0)
    .map((layer) => ({ tone: layer.tone, cells: layer.days.map(({ cellIndex }) => cellIndex) }));
}
