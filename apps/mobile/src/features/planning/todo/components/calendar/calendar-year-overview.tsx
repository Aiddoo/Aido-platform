import { getYearMonths } from '@src/shared/date/calendar-year';
import type { DateKey } from '@src/shared/date/date-key';
import { formatDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { Box, getTextMetrics, Text } from '@src/shared/ui';
import { useMemo } from 'react';

import type { CompletionsByDate } from '../../domains/daily-completion.model';
import { getCalendarYearOverviewLayout, getMonthOrigin } from '../../utils/calendar-year.geometry';
import { getYearDayMarks } from '../../utils/calendar-year.view-model';
import { CalendarYearCanvas } from './calendar-year-canvas';

interface CalendarYearOverviewProps {
  /** 보일 해의 1월 1일 */
  yearKey: DateKey;
  width: number;
  height: number;
  /** 아직 받지 못했으면 없다. 받으면 같은 자리에 표시가 나타난다 */
  completions?: CompletionsByDate;
  /** 달 이름이 들어가지 않는 작은 자리에서 끈다 */
  hasMonthNames?: boolean;
}

/** 주어진 자리에 열두 달이 모두 들게 줄인 한 해. 누를 수 없고 표시는 한 해 보기와 같은 그림이다 */
export function CalendarYearOverview({
  yearKey,
  width,
  height,
  completions,
  hasMonthNames = true,
}: CalendarYearOverviewProps) {
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const { fontScale } = useFontScale();
  const headHeight = hasMonthNames ? getTextMetrics('e2', fontScale).lineHeight : 0;
  // 아래 셋이 바뀌면 네이티브 그림을 새로 만든다. 입력이 같으면 같은 값임을 고정한다
  const layout = useMemo(
    () => getCalendarYearOverviewLayout({ width, height, headHeight }),
    [width, height, headHeight],
  );
  const months = useMemo(() => getYearMonths(yearKey, todayKey), [yearKey, todayKey]);
  const marks = useMemo(
    () => completions && getYearDayMarks(months, completions),
    [months, completions],
  );

  return (
    <Box style={{ width, height: layout.height }}>
      <CalendarYearCanvas layout={layout} months={months} marks={marks} />
      {hasMonthNames &&
        months.map(({ monthKey }, monthIndex) => {
          const { x, y } = getMonthOrigin(layout, monthIndex);
          return (
            <Text
              key={monthKey}
              size="e2"
              weight="bold"
              numberOfLines={1}
              className="absolute"
              style={{ left: x, top: y, width: layout.monthWidth + layout.columnGap }}
            >
              {formatDateKeyLabel(monthKey, 'month', dateFormatContext)}
            </Text>
          );
        })}
    </Box>
  );
}
