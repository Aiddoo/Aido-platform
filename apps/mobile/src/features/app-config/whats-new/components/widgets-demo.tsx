import {
  WIDGET_ON_HERO_COLORS,
  WIDGET_PALETTES,
} from '@src/features/device/widget/constants/widget.constants';
import type { CompletionsByDate } from '@src/features/planning/todo/domains/daily-completions.model';
import { DAYS_PER_WEEK } from '@src/shared/constants/time-units';
import { getYearMonths, type YearMonth } from '@src/shared/date/calendar-year';
import {
  addDaysToDateKey,
  type DateKey,
  getDayOfMonth,
  getDaysInDateKeyMonth,
} from '@src/shared/date/date-key';
import { formatDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useLayoutSize } from '@src/shared/hooks/use-layout-size';
import { useTranslation } from '@src/shared/i18n';
import { Box, HStack, Mascot, Text, VStack } from '@src/shared/ui';
import { chunk, partition, range } from 'es-toolkit';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useUniwind } from 'uniwind';

import { useDemoScript } from '../hooks/use-demo-script';
import {
  createDemoYearCompletions,
  DEMO_MONTH_COMPLETIONS,
  DEMO_MONTH_KEY,
  DEMO_WINDING_DATE_KEY,
  DEMO_YEAR_KEY,
} from '../utils/release-2-0-0-demo.view-model';
import { WhatsNewStep } from './whats-new-step';

const DEMO_FRAME_MS = 450;
const DEMO_REMAINING_COUNT = 3;

// 아래 크기는 줄이기 전의 pt다. 위젯은 앱 글자 크기를 따르지 않아 묶음째 무대에 맞춰 줄인다
const SMALL_WIDGET_SIZE = 140;
const WIDGET_GAP = 12;
const YEAR_WIDGET_HEIGHT = 124;
const BOARD = {
  width: SMALL_WIDGET_SIZE * 2 + WIDGET_GAP,
  height: SMALL_WIDGET_SIZE + WIDGET_GAP + YEAR_WIDGET_HEIGHT,
} as const;
const MAX_BOARD_SCALE = 1.2;

const TODAY_PLATE_HEIGHT = 92;
const MONTH_PLATE_HEIGHT = 38;
const YEAR_PLATE_WIDTH = 92;
const YEAR_MONTH_COUNT = 6;
const YEAR_MONTHS_PER_ROW = 3;
/** 날 하나의 자리와 그 안의 점 */
const YEAR_DOT = { cell: 6, radius: 2.1 } as const;
const YEAR_MAX_WEEKS = 6;
const WEEK_HEIGHT = 22;

/** 물결 하나의 길이와, 가운데 선이 판 끝에서 들어온 거리, 곡선의 조절점이 그 선에서 벗어난 거리 */
const WAVE = { length: 24, inset: 5, control: 7 } as const;

/** 홈 화면에 위젯 셋이 차례로 놓인다 */
export function WidgetsDemo() {
  const [size, handleLayout] = useLayoutSize();
  const [yearCompletions] = useState(createDemoYearCompletions);
  const frame = useDemoScript({ frameCount: 3, frameMs: DEMO_FRAME_MS });
  const scale =
    size == null
      ? 0
      : Math.min(size.width / BOARD.width, size.height / BOARD.height, MAX_BOARD_SCALE);

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* 흰 위젯이 도드라지게 무대 끝까지 배경을 깐다 */}
      <Box className="absolute inset-0 bg-default" />
      <Box
        flex={1}
        className="items-center justify-center"
        pointerEvents="none"
        onLayout={handleLayout}
      >
        <VStack gap={WIDGET_GAP} style={{ ...BOARD, transform: [{ scale }] }}>
          <HStack gap={WIDGET_GAP}>
            <WhatsNewStep.Reveal isVisible={frame >= 1}>
              <TodayWidget />
            </WhatsNewStep.Reveal>
            <WhatsNewStep.Reveal isVisible={frame >= 2}>
              <CalendarWidget />
            </WhatsNewStep.Reveal>
          </HStack>
          <WhatsNewStep.Reveal isVisible={frame >= 3}>
            <YearWidget completions={yearCompletions} />
          </WhatsNewStep.Reveal>
        </VStack>
      </Box>
    </WhatsNewStep.Stage>
  );
}

function TodayWidget() {
  const { t } = useTranslation('whatsNew');
  const palette = useWidgetPalette();

  return (
    <WidgetPaper width={SMALL_WIDGET_SIZE} height={SMALL_WIDGET_SIZE}>
      <WavePlate width={SMALL_WIDGET_SIZE} height={TODAY_PLATE_HEIGHT} edge="bottom" />
      <Mascot pose="seated" className="absolute right-2.5 h-10" style={{ top: 44 }} />
      <HStack align="baseline" gap={4} className="px-3.5 pt-1.5">
        <WidgetText fontSize={38} color={WIDGET_ON_HERO_COLORS.text} weight="bold">
          {DEMO_REMAINING_COUNT}
        </WidgetText>
        <WidgetText fontSize={13} color={WIDGET_ON_HERO_COLORS.text} weight="bold">
          {t('v2_0_0.demo.widgetRemaining')}
        </WidgetText>
      </HStack>
      <Box className="absolute inset-x-3.5 bottom-2.5">
        <WidgetText fontSize={13} color={palette.ink} weight="semibold">
          {t('v2_0_0.demo.todayTodo')}
        </WidgetText>
        <WidgetText fontSize={11} color={palette.muted}>
          {t('v2_0_0.demo.widgetTime')}
        </WidgetText>
      </Box>
    </WidgetPaper>
  );
}

function CalendarWidget() {
  const dateFormatContext = useDateFormatContext();
  const weeks = chunk(
    range(getDaysInDateKeyMonth(DEMO_MONTH_KEY)).map((dayIndex) =>
      addDaysToDateKey(DEMO_MONTH_KEY, dayIndex),
    ),
    DAYS_PER_WEEK,
  );

  return (
    <WidgetPaper width={SMALL_WIDGET_SIZE} height={SMALL_WIDGET_SIZE}>
      <WavePlate width={SMALL_WIDGET_SIZE} height={MONTH_PLATE_HEIGHT} edge="bottom" />
      <Box className="px-3.5 pt-1.5">
        <WidgetText fontSize={15} color={WIDGET_ON_HERO_COLORS.text} weight="bold">
          {formatDateKeyLabel(DEMO_MONTH_KEY, 'month', dateFormatContext)}
        </WidgetText>
      </Box>
      <Box className="absolute inset-x-2.5 bottom-2">
        {weeks.map((week) => (
          <HStack key={week[0]} align="center" style={{ height: WEEK_HEIGHT }}>
            {week.map((dateKey, dayIndex) => (
              <CalendarWidgetDay
                key={dateKey}
                dateKey={dateKey}
                joinsPrevious={isDayComplete(week[dayIndex - 1])}
                joinsNext={isDayComplete(week[dayIndex + 1])}
              />
            ))}
          </HStack>
        ))}
      </Box>
    </WidgetPaper>
  );
}

function isDayComplete(dateKey: DateKey | undefined): boolean {
  return dateKey != null && DEMO_MONTH_COMPLETIONS.finished[dateKey]?.isComplete === true;
}

interface CalendarWidgetDayProps {
  dateKey: DateKey;
  /** 이웃한 날도 다 했으면 띠가 이어진다 */
  joinsPrevious: boolean;
  joinsNext: boolean;
}

function CalendarWidgetDay({ dateKey, joinsPrevious, joinsNext }: CalendarWidgetDayProps) {
  const palette = useWidgetPalette();
  const isToday = dateKey === DEMO_WINDING_DATE_KEY;
  const isComplete = isDayComplete(dateKey);
  const bandRadius = { start: joinsPrevious ? 0 : 9, end: joinsNext ? 0 : 9 };
  const numberColor = isComplete ? palette.bandInk : palette.muted;

  return (
    <Box flex={1} className="h-4.5 items-center justify-center">
      {isComplete && (
        <Box
          className="absolute inset-0"
          style={{
            backgroundColor: palette.band,
            borderTopLeftRadius: bandRadius.start,
            borderBottomLeftRadius: bandRadius.start,
            borderTopRightRadius: bandRadius.end,
            borderBottomRightRadius: bandRadius.end,
          }}
        />
      )}
      {isToday && (
        <Box
          className="absolute size-4.5 rounded-full"
          style={{ backgroundColor: palette.today }}
        />
      )}
      <WidgetText
        fontSize={9}
        color={isToday ? WIDGET_ON_HERO_COLORS.text : numberColor}
        weight={isToday ? 'bold' : 'semibold'}
      >
        {getDayOfMonth(dateKey)}
      </WidgetText>
    </Box>
  );
}

function YearWidget({ completions }: { completions: CompletionsByDate }) {
  const { t } = useTranslation('widget');
  const months = getYearMonths(DEMO_YEAR_KEY, DEMO_YEAR_KEY).slice(0, YEAR_MONTH_COUNT);
  const completeCount = months
    .flatMap(({ days }) => days)
    .filter(({ dateKey }) => completions[dateKey]?.isComplete === true).length;

  return (
    <WidgetPaper width={BOARD.width} height={YEAR_WIDGET_HEIGHT}>
      <WavePlate width={YEAR_PLATE_WIDTH} height={YEAR_WIDGET_HEIGHT} edge="right" />
      <Box className="absolute top-3 left-3.5" style={{ width: YEAR_PLATE_WIDTH - 22 }}>
        <WidgetText fontSize={19} color={WIDGET_ON_HERO_COLORS.text} weight="bold">
          {t('year.count', { count: completeCount })}
        </WidgetText>
        <WidgetText
          fontSize={11}
          color={WIDGET_ON_HERO_COLORS.text}
          weight="semibold"
          numberOfLines={2}
        >
          {t('year.caption')}
        </WidgetText>
      </Box>
      <Mascot pose="seated" className="absolute bottom-2 left-3 h-11" />
      <VStack
        className="absolute inset-y-0 right-3.5 justify-center"
        gap={6}
        style={{ left: YEAR_PLATE_WIDTH + 12 }}
      >
        {chunk(months, YEAR_MONTHS_PER_ROW).map((row) => (
          <HStack key={row[0]?.monthKey} className="justify-between">
            {row.map((month) => (
              <YearWidgetMonth key={month.monthKey} month={month} completions={completions} />
            ))}
          </HStack>
        ))}
      </VStack>
    </WidgetPaper>
  );
}

interface YearWidgetMonthProps {
  month: YearMonth;
  completions: CompletionsByDate;
}

function YearWidgetMonth({ month, completions }: YearWidgetMonthProps) {
  const dateFormatContext = useDateFormatContext();
  const palette = useWidgetPalette();
  const [completeDays, otherDays] = partition(
    month.days,
    ({ dateKey }) => completions[dateKey]?.isComplete === true,
  );

  return (
    <VStack>
      <WidgetText fontSize={9} color={palette.muted} weight="semibold">
        {formatDateKeyLabel(month.monthKey, 'month', dateFormatContext)}
      </WidgetText>
      <Svg width={YEAR_DOT.cell * DAYS_PER_WEEK} height={YEAR_DOT.cell * YEAR_MAX_WEEKS}>
        <Path d={getDotsPath(otherDays)} fill={palette.dotPast} />
        <Path d={getDotsPath(completeDays)} fill={palette.dotComplete} />
      </Svg>
    </VStack>
  );
}

function getDotsPath(days: YearMonth['days']): string {
  const { cell, radius } = YEAR_DOT;

  return days
    .map(({ cellIndex }) => {
      const left = (cellIndex % DAYS_PER_WEEK) * cell + cell / 2 - radius;
      const middle = Math.floor(cellIndex / DAYS_PER_WEEK) * cell + cell / 2;
      const arc = `a${radius} ${radius} 0 1 0`;
      return `M${left} ${middle}${arc} ${radius * 2} 0${arc} ${-radius * 2} 0`;
    })
    .join('');
}

interface WidgetPaperProps {
  width: number;
  height: number;
  children: ReactNode;
}

function WidgetPaper({ width, height, children }: WidgetPaperProps) {
  const palette = useWidgetPalette();

  return (
    <Box
      className="overflow-hidden rounded-3xl"
      style={{ width, height, backgroundColor: palette.paper }}
    >
      {children}
    </Box>
  );
}

interface WavePlateProps {
  width: number;
  height: number;
  edge: 'bottom' | 'right';
}

/** 한 변이 물결치는 주황 판 */
function WavePlate({ width, height, edge }: WavePlateProps) {
  const palette = useWidgetPalette();

  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
      <Path d={getWavePlatePath({ width, height, edge })} fill={palette.hero} />
    </Svg>
  );
}

function getWavePlatePath({ width, height, edge }: WavePlateProps): string {
  const [length, depth] = edge === 'bottom' ? [width, height] : [height, width];
  const waveCount = Math.round(length / WAVE.length);
  const step = length / waveCount;
  const base = depth - WAVE.inset;
  // 변을 따라간 거리와 판의 깊이를 가로세로 좌표로 바꾼다
  const toPoint = (along: number, across: number) =>
    edge === 'bottom' ? `${along} ${across}` : `${across} ${along}`;
  const waves = range(waveCount).map((index) => {
    const control = base + (index % 2 === 0 ? WAVE.control : -WAVE.control);
    return `Q${toPoint((index + 0.5) * step, control)} ${toPoint((index + 1) * step, base)}`;
  });

  return `M0 0L${toPoint(0, base)}${waves.join('')}L${toPoint(length, 0)}Z`;
}

interface WidgetTextProps extends Pick<
  ComponentProps<typeof Text>,
  'weight' | 'numberOfLines' | 'children'
> {
  fontSize: number;
  color: string;
}

/** 위젯 글자는 앱의 글자 크기 설정을 따르지 않는다 */
function WidgetText({ fontSize, color, ...props }: WidgetTextProps) {
  return (
    <Text
      numberOfLines={1}
      className="tabular-nums"
      style={{ fontSize, lineHeight: fontSize * 1.25, color }}
      {...props}
    />
  );
}

/** 위젯과 같은 색표를 그대로 쓴다 */
function useWidgetPalette() {
  const { theme } = useUniwind();

  return WIDGET_PALETTES[theme === 'dark' ? 'dark' : 'light'];
}
