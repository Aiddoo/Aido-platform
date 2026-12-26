import { DAYS_PER_WEEK, MONTHS_PER_YEAR } from '@src/shared/constants/time-units';
import { range } from 'es-toolkit';
import { mix } from 'react-native-skia';

import {
  getBallGrooves,
  type MarkCurve,
  type MarkPoint,
} from './calendar-completion-mark.geometry';

const PADDING_X = 16;
/** 이보다 좁거나 글자가 크면 달을 둘씩 놓는다 */
const THREE_COLUMN_MIN_WIDTH = 330;
const THREE_COLUMN_MAX_FONT_SCALE = 1.1;
const MONTH_COLUMNS = {
  three: { count: 3, gap: 16, headScale: 1 },
  two: { count: 2, gap: 22, headScale: 1.18 },
} as const;
const MONTH_HEAD_HEIGHT = 27;
const ROW_GAP = 5.4;
const MONTH_BOTTOM_GAP = 14;
/** 몇 주가 걸친 달이든 높이가 같아 열두 달이 줄을 맞춘다 */
const WEEKS_PER_MONTH_CELL = 6;
/** 열두 달 아래에 표시를 읽는 법을 두는 줄 */
const LEGEND_HEIGHT = 30;

// 아래는 하루 칸 폭에 대한 비율이다
const DAY_NUMBER_SIZE_RATIO = 0.56;
const DAY_CIRCLE_RADIUS_RATIO = 0.47;
const DAY_GROOVE = {
  shape: { offsets: [-0.5, 0.02, 0.52], bend: 0.3, halfWidth: 0.86 },
  radiusRatio: 0.44,
  widthRatio: 0.07,
} as const;
/** 남은 날의 숫자 밑 물결 */
const DAY_WAVE = {
  steps: 20,
  widthRatio: 0.66,
  offsetRatio: 0.6,
  amplitudeRatio: 0.085,
  strokeRatio: 0.085,
  halfWaves: 5,
} as const;
/** 숫자가 이보다 작으면 읽히지 않아 점으로 줄인다 */
const MIN_NUMBER_SIZE = 4;
const DAY_DOT_RADIUS_RATIO = 0.1;

/** 줄여 그린 한 해. 자리의 모양에 맞춰 칸이 가장 커지는 열 수를 고른다. 나머지는 하루 칸 폭에 대한 비율이다 */
const OVERVIEW = {
  columnCounts: [3, 4, 6],
  columnGapRatio: 1.2,
  rowHeightRatio: 1.3,
  monthGapRatio: 0.8,
} as const;

export interface CalendarYearLayout {
  /** 열두 달의 왼쪽 여백 */
  paddingX: number;
  columnCount: number;
  monthWidth: number;
  monthHeight: number;
  columnGap: number;
  headHeight: number;
  cellWidth: number;
  rowHeight: number;
  monthsHeight: number;
  /** 열두 달과 읽는 법 줄을 더한 높이 */
  height: number;
}

interface CalendarYearLayoutInput {
  pageWidth: number;
  fontScaleRatio: number;
}

/** 폭과 글자 배율만으로 정해져 기록을 받기 전과 뒤의 높이가 같다 */
export function getCalendarYearLayout({
  pageWidth,
  fontScaleRatio,
}: CalendarYearLayoutInput): CalendarYearLayout {
  const width = pageWidth - PADDING_X * 2;
  const canFitThree =
    THREE_COLUMN_MIN_WIDTH <= width && fontScaleRatio <= THREE_COLUMN_MAX_FONT_SCALE;
  const { count, gap, headScale } = canFitThree ? MONTH_COLUMNS.three : MONTH_COLUMNS.two;
  const monthWidth = (width - gap * (count - 1)) / count;
  const cellWidth = monthWidth / DAYS_PER_WEEK;
  const headHeight = Math.round(MONTH_HEAD_HEIGHT * headScale);
  const rowHeight = cellWidth + ROW_GAP;
  const monthHeight = Math.round(headHeight + WEEKS_PER_MONTH_CELL * rowHeight + MONTH_BOTTOM_GAP);
  const monthsHeight = monthHeight * (MONTHS_PER_YEAR / count);

  return {
    paddingX: PADDING_X,
    columnCount: count,
    monthWidth,
    monthHeight,
    columnGap: gap,
    headHeight,
    cellWidth,
    rowHeight,
    monthsHeight,
    height: monthsHeight + LEGEND_HEIGHT,
  };
}

interface CalendarYearOverviewLayoutInput {
  width: number;
  height: number;
  /** 달 이름이 쓰는 높이. 이름이 없으면 0이다 */
  headHeight: number;
}

/** 열두 달이 주어진 자리 안에 모두 드는 배치. 남는 폭은 양옆으로 나눈다 */
export function getCalendarYearOverviewLayout({
  width,
  height,
  headHeight,
}: CalendarYearOverviewLayoutInput): CalendarYearLayout {
  const { columnGapRatio, rowHeightRatio, monthGapRatio } = OVERVIEW;
  const { columnCount, cellsAcross, cellWidth } = OVERVIEW.columnCounts
    .map((count) => {
      const rowCount = MONTHS_PER_YEAR / count;
      const cellsAcross = count * DAYS_PER_WEEK + (count - 1) * columnGapRatio;
      const cellsDown =
        rowCount * WEEKS_PER_MONTH_CELL * rowHeightRatio + (rowCount - 1) * monthGapRatio;
      return {
        columnCount: count,
        cellsAcross,
        cellWidth: Math.max(
          0,
          Math.min(width / cellsAcross, (height - rowCount * headHeight) / cellsDown),
        ),
      };
    })
    .reduce((widest, candidate) => (widest.cellWidth < candidate.cellWidth ? candidate : widest));
  const rowHeight = cellWidth * rowHeightRatio;
  const monthGap = cellWidth * monthGapRatio;
  const monthHeight = headHeight + WEEKS_PER_MONTH_CELL * rowHeight + monthGap;
  const monthsHeight = monthHeight * (MONTHS_PER_YEAR / columnCount) - monthGap;

  return {
    paddingX: (width - cellWidth * cellsAcross) / 2,
    columnCount,
    monthWidth: cellWidth * DAYS_PER_WEEK,
    monthHeight,
    columnGap: cellWidth * columnGapRatio,
    headHeight,
    cellWidth,
    rowHeight,
    monthsHeight,
    height: monthsHeight,
  };
}

export function getMonthOrigin(layout: CalendarYearLayout, monthIndex: number): MarkPoint {
  const { paddingX, columnCount, monthWidth, columnGap, monthHeight } = layout;

  return {
    x: paddingX + (monthIndex % columnCount) * (monthWidth + columnGap),
    y: Math.floor(monthIndex / columnCount) * monthHeight,
  };
}

/** `cellIndex`는 그 달 첫 주의 첫 칸부터 센 자리다 */
export function getDayCenter(
  layout: CalendarYearLayout,
  { monthIndex, cellIndex }: { monthIndex: number; cellIndex: number },
): MarkPoint {
  const { headHeight, cellWidth, rowHeight } = layout;
  const origin = getMonthOrigin(layout, monthIndex);

  return {
    x: origin.x + ((cellIndex % DAYS_PER_WEEK) + 0.5) * cellWidth,
    y: origin.y + headHeight + Math.floor(cellIndex / DAYS_PER_WEEK) * rowHeight + cellWidth / 2,
  };
}

interface YearDayShapes {
  numberSize: number;
  /** 숫자 대신 찍는 점. 숫자가 읽히는 칸에는 없다 */
  dotRadius: number | null;
  circleRadius: number;
  /** `GROOVE_TILT_DEGREES`만큼 기울여 그린다 */
  grooves: readonly MarkCurve[];
  grooveWidth: number;
  wave: readonly MarkPoint[];
  waveWidth: number;
}

/** 하루 칸의 모양. 숫자의 가운데가 (0, 0)이고 365일이 함께 쓴다 */
export function getYearDayShapes(cellWidth: number): YearDayShapes {
  const numberSize = cellWidth * DAY_NUMBER_SIZE_RATIO;

  return {
    numberSize,
    dotRadius: numberSize < MIN_NUMBER_SIZE ? cellWidth * DAY_DOT_RADIUS_RATIO : null,
    circleRadius: cellWidth * DAY_CIRCLE_RADIUS_RATIO,
    grooves: getBallGrooves(cellWidth * DAY_GROOVE.radiusRatio, DAY_GROOVE.shape),
    grooveWidth: cellWidth * DAY_GROOVE.widthRatio,
    wave: range(DAY_WAVE.steps + 1).map((step) => {
      const progress = step / DAY_WAVE.steps;
      return {
        x: mix(progress, -0.5, 0.5) * cellWidth * DAY_WAVE.widthRatio,
        y:
          cellWidth * DAY_WAVE.offsetRatio +
          Math.sin(progress * Math.PI * DAY_WAVE.halfWaves) * cellWidth * DAY_WAVE.amplitudeRatio,
      };
    }),
    waveWidth: cellWidth * DAY_WAVE.strokeRatio,
  };
}
