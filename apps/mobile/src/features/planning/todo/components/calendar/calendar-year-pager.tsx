import { getYearStartDateKey } from '@src/shared/date/date-key';
import { formatDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { Box, HStack, Text, type TextColor } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { PressableFeedback } from 'heroui-native';
import { type ComponentProps, type ReactNode, useMemo } from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

import { useCalendarView } from '../../hooks/use-calendar-view';
import { useCompleteDayPaper } from '../../hooks/use-complete-day-paper';
import { useFeedDateKey } from '../../hooks/use-feed-params';
import { useGetYearlyCompletionsQueryOptions } from '../../queries/todo.queries';
import { GROOVE_TILT_DEGREES } from '../../utils/calendar-completion-mark.geometry';
import {
  getCalendarYearLayout,
  getMonthOrigin,
  getYearDayShapes,
} from '../../utils/calendar-year.geometry';
import {
  getCompleteDayCount,
  getYearDayMarks,
  getYearMonths,
  type YearPeriod,
} from '../../utils/calendar-year.view-model';
import { CalendarYearCanvas } from './calendar-year-canvas';

const MONTH_NAME_COLORS = {
  past: 'default',
  current: 'accent',
  upcoming: 'muted',
} as const satisfies Record<YearPeriod, TextColor>;
const LEGEND_CELL_WIDTH = 17;

interface CalendarYearPagerProps {
  pageWidth: number;
}

/** 고른 날의 내 한 해. 날짜 숫자는 장식이고 누르는 자리는 달 하나다. 해는 제목 줄의 이전·다음으로 넘긴다 */
export function CalendarYearPager({ pageWidth }: CalendarYearPagerProps) {
  const { t } = useTranslation(['todo', 'common']);
  const dateFormatContext = useDateFormatContext();
  const [selectedDateKey] = useFeedDateKey();
  const [, { openMonth }] = useCalendarView();
  const todayKey = useTodayKey();
  const fontScaleRatio = useFontScaleRatio();
  const yearKey = getYearStartDateKey(selectedDateKey);
  // 받기 전에도 날짜는 먼저 보이고, 표시는 받은 뒤 같은 자리에 나타난다
  const { data: completions } = useQuery(useGetYearlyCompletionsQueryOptions({ year: yearKey }));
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
        <CalendarYearPager.Legend color={marks?.at(0)?.color} />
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

interface CalendarYearPagerLegendProps {
  /** 이 해에 보이는 색 하나. 표시가 없는 해는 없다 */
  color: string | undefined;
}

/** 표시를 읽는 법. 날짜마다 정확한 수는 월 보기의 칸이 읽어 준다 */
function CalendarYearPagerLegend({ color }: CalendarYearPagerLegendProps) {
  const { t } = useTranslation('todo');
  const accentColor = useResolvedColor('text-accent');
  const [paperColor, paperRatio] = useCompleteDayPaper();
  const shapes = getYearDayShapes(LEGEND_CELL_WIDTH);
  const markColor = color ?? accentColor;

  return (
    <HStack
      justify="center"
      gap={16}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <LegendItem name={t('calendar.legend.completeDay')}>
        <Circle r={shapes.circleRadius} fill={markColor} fillOpacity={1 - paperRatio} />
        {shapes.grooves.map(({ start, control, end }) => (
          <Path
            key={start.y}
            d={`M${start.x} ${start.y}Q${control.x} ${control.y} ${end.x} ${end.y}`}
            stroke={paperColor}
            strokeWidth={shapes.grooveWidth}
            strokeLinecap="round"
            fill="none"
            transform={`rotate(${GROOVE_TILT_DEGREES})`}
          />
        ))}
      </LegendItem>
      <LegendItem name={t('calendar.legend.remainingDay')}>
        <Path
          d={`M${shapes.wave.map(({ x, y }) => `${x} ${y - LEGEND_CELL_WIDTH / 2}`).join('L')}`}
          stroke={markColor}
          strokeWidth={shapes.waveWidth}
          strokeLinecap="round"
          fill="none"
        />
      </LegendItem>
    </HStack>
  );
}
CalendarYearPager.Legend = CalendarYearPagerLegend;

function LegendItem({ name, children }: { name: string; children: ReactNode }) {
  const halfWidth = LEGEND_CELL_WIDTH / 2;

  return (
    <HStack gap={6} align="center">
      <Svg
        width={LEGEND_CELL_WIDTH}
        height={LEGEND_CELL_WIDTH}
        viewBox={`${-halfWidth} ${-halfWidth} ${LEGEND_CELL_WIDTH} ${LEGEND_CELL_WIDTH}`}
      >
        {children}
      </Svg>
      <Text size="e1" weight="semibold" color="muted">
        {name}
      </Text>
    </HStack>
  );
}
