import { getYearStartDateKey } from '@src/shared/date/date-key';
import { formatDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { Box, HStack, Text, type TextColor } from '@src/shared/ui';
import { PressableFeedback } from 'heroui-native';
import { type ComponentProps, useMemo } from 'react';

import type { CompletionsByDate } from '../../domains/daily-completion.model';
import { useCalendarView } from '../../hooks/use-calendar-view';
import { useFeedDateKey } from '../../hooks/use-feed-params';
import { getCalendarYearLayout, getMonthOrigin } from '../../utils/calendar-year.geometry';
import {
  getCompleteDayCount,
  getYearDayMarks,
  getYearMonths,
  type YearPeriod,
} from '../../utils/calendar-year.view-model';
import { CalendarYearCanvas } from './calendar-year-canvas';
import { CalendarYearLegend } from './calendar-year-legend';

const MONTH_NAME_COLORS = {
  past: 'default',
  current: 'accent',
  upcoming: 'muted',
} as const satisfies Record<YearPeriod, TextColor>;

export interface CalendarYearProps {
  pageWidth: number;
}

interface CalendarYearPagerProps extends CalendarYearProps {
  /** 아직 받지 못했으면 없다. 날짜는 먼저 보이고 표시는 받은 뒤 같은 자리에 나타난다 */
  completions?: CompletionsByDate;
}

/** 고른 날의 해. 날짜 숫자는 장식이고 누르는 자리는 달 하나다. 해는 제목 줄의 이전·다음으로 넘긴다 */
export function CalendarYearPager({ pageWidth, completions }: CalendarYearPagerProps) {
  const { t } = useTranslation(['todo', 'common']);
  const dateFormatContext = useDateFormatContext();
  const [selectedDateKey] = useFeedDateKey();
  const [, { openMonth }] = useCalendarView();
  const todayKey = useTodayKey();
  const fontScaleRatio = useFontScaleRatio();
  const yearKey = getYearStartDateKey(selectedDateKey);
  // 아래 셋이 바뀌면 네이티브 그림을 새로 만든다. 입력이 같으면 같은 값임을 고정한다
  const layout = useMemo(
    () => getCalendarYearLayout({ pageWidth, fontScaleRatio }),
    [pageWidth, fontScaleRatio],
  );
  const months = useMemo(() => getYearMonths(yearKey, todayKey), [yearKey, todayKey]);
  const marks = useMemo(
    () => completions && getYearDayMarks(months, completions),
    [months, completions],
  );

  return (
    <Box style={{ height: layout.height }}>
      <CalendarYearCanvas layout={layout} months={months} marks={marks} />
      {months.map((month, monthIndex) => {
        const { x, y } = getMonthOrigin(layout, monthIndex);
        const name = formatDateKeyLabel(month.monthKey, 'month', dateFormatContext);
        const count = completions == null ? 0 : getCompleteDayCount(month, completions);
        return (
          <Box
            key={month.monthKey}
            className="absolute"
            style={{ left: x, top: y, width: layout.monthWidth, height: layout.monthHeight }}
          >
            <CalendarYearPager.Month
              name={name}
              period={month.period}
              completeDaysText={count === 0 ? undefined : t('common:dayCount.days', { count })}
              accessibilityLabel={
                count === 0 ? name : t('todo:calendar.monthCompleteDays', { month: name, count })
              }
              onPress={() => openMonth(month.monthKey)}
              testID={`calendar-year-month-${month.monthKey}`}
            />
          </Box>
        );
      })}
      <Box className="absolute inset-x-0" style={{ top: layout.monthsHeight }}>
        <CalendarYearLegend color={marks?.at(0)?.color} />
      </Box>
    </Box>
  );
}

interface CalendarYearPagerMonthProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'className'
> {
  name: string;
  period: YearPeriod;
  /** 다 한 날의 수. 하루도 없으면 없다 */
  completeDaysText: string | undefined;
}

function CalendarYearPagerMonth({
  name,
  period,
  completeDaysText,
  ...props
}: CalendarYearPagerMonthProps) {
  return (
    <PressableFeedback accessibilityRole="button" className="flex-1" {...props}>
      <HStack justify="between" align="baseline">
        <Text size="b3" weight="bold" numberOfLines={1} color={MONTH_NAME_COLORS[period]}>
          {name}
        </Text>
        {completeDaysText != null && (
          <Text
            size="e1"
            weight="semibold"
            color="muted"
            numberOfLines={1}
            className="tabular-nums"
          >
            {completeDaysText}
          </Text>
        )}
      </HStack>
    </PressableFeedback>
  );
}
CalendarYearPager.Month = CalendarYearPagerMonth;
