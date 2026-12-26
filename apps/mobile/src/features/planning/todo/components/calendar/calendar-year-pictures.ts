import type { YearMonth, YearPeriod } from '@src/shared/date/calendar-year';
import { compact, range, sumBy } from 'es-toolkit';
import { mixColors, Skia, type SkPath, type SkPicture } from 'react-native-skia';

import {
  CALENDAR_DIGIT_FONT_SIZE,
  CALENDAR_DIGIT_HEIGHT,
  CALENDAR_DIGIT_OUTLINES,
} from '../../constants/calendar-digit-outlines.constants';
import { GROOVE_TILT_DEGREES } from '../../utils/calendar-completion-mark.geometry';
import {
  type CalendarYearLayout,
  getDayCenter,
  getYearDayShapes,
} from '../../utils/calendar-year.geometry';
import type { YearDayMark } from '../../utils/calendar-year.view-model';
import { recordPicture } from './mark-brush';

const DAY_NUMBERS = range(1, 32);
const GROOVE_OPACITY = 0.75;
/** 점은 숫자보다 물러나 표시의 색이 먼저 보인다 */
const DOT_OPACITY = 0.2;

/** 1~31의 글자 크기 100 경로. 가운데가 (0, 0)이다 */
function createDayNumberPaths(): SkPath[] {
  const builder = Skia.PathBuilder.Make();
  const digits = CALENDAR_DIGIT_OUTLINES.map(({ advance, path }) => ({
    advance,
    outline: Skia.Path.MakeFromSVGString(path),
  }));
  const paths = DAY_NUMBERS.map((dayNumber) => {
    const dayDigits = compact([...String(dayNumber)].map((digit) => digits[Number(digit)]));
    // 뒤 글자부터 넣고 앞 글자의 폭만큼 밀어 폭을 재지 않고 이어 놓는다
    for (const { advance, outline } of dayDigits.toReversed()) {
      builder.offset(advance, 0);
      if (outline != null) {
        builder.addPath(outline);
      }
    }
    const width = sumBy(dayDigits, (digit) => digit.advance);
    return builder.offset(-width / 2, CALENDAR_DIGIT_HEIGHT / 2).detach();
  });
  for (const { outline } of digits) {
    outline?.dispose();
  }
  builder.dispose();

  return paths;
}

interface YearNumbersInput {
  layout: CalendarYearLayout;
  months: readonly YearMonth[];
  /** 오늘 원의 색 */
  todayColor: string;
  numberStyles: Record<YearPeriod, { color: string; opacity: number }>;
}

/** 한 해의 날짜 숫자와 오늘 원. 완료 기록과 상관없어 받기 전에도 보인다 */
export function recordYearNumbers({
  layout,
  months,
  todayColor,
  numberStyles,
}: YearNumbersInput): SkPicture {
  const { numberSize, dotRadius, circleRadius } = getYearDayShapes(layout.cellWidth);
  const scale = numberSize / CALENDAR_DIGIT_FONT_SIZE;
  const numberPaths = createDayNumberPaths();
  const picture = recordPicture((brush) => {
    for (const [monthIndex, { days }] of months.entries()) {
      for (const { dayNumber, cellIndex, period } of days) {
        const numberPath = numberPaths[dayNumber - 1];
        const { color, opacity } = numberStyles[period];
        brush.drawAt(getDayCenter(layout, { monthIndex, cellIndex }), () => {
          if (period === 'current') {
            brush.fillCircle(circleRadius, { color: Skia.Color(todayColor) });
          }
          if (dotRadius != null) {
            brush.fillCircle(dotRadius, {
              color: Skia.Color(color),
              opacity: opacity * DOT_OPACITY,
            });
            return;
          }
          if (numberPath != null) {
            brush.drawAt({ scale }, () =>
              brush.fill(numberPath, { color: Skia.Color(color), opacity }),
            );
          }
        });
      }
    }
  });
  for (const numberPath of numberPaths) {
    numberPath.dispose();
  }

  return picture;
}

interface YearMarksInput {
  layout: CalendarYearLayout;
  marks: readonly YearDayMark[];
  /** 다 한 날의 색을 옅게 하고 실 결을 그리는 바탕색 */
  paperColor: string;
  /** 다 한 날의 원에 섞는 바탕색의 비율 */
  paperRatio: number;
}

/** 다 한 날은 옅은 원과 실 결, 남은 날은 숫자 밑 물결이다 */
export function recordYearMarks({
  layout,
  marks,
  paperColor,
  paperRatio,
}: YearMarksInput): SkPicture {
  const shapes = getYearDayShapes(layout.cellWidth);
  const grooveColor = Skia.Color(paperColor);

  return recordPicture((brush) => {
    const grooves = brush.curves(shapes.grooves);
    const wave = brush.line(shapes.wave);
    const drawCompleteDay = (color: string) => {
      brush.fillCircle(shapes.circleRadius, { color: mixColors(paperRatio, color, paperColor) });
      brush.drawAt({ degrees: GROOVE_TILT_DEGREES }, () =>
        brush.stroke(grooves, {
          color: grooveColor,
          width: shapes.grooveWidth,
          opacity: GROOVE_OPACITY,
        }),
      );
    };
    const drawRemainingDay = (color: string) =>
      brush.stroke(wave, { color: Skia.Color(color), width: shapes.waveWidth });

    for (const { monthIndex, cellIndex, color, isComplete } of marks) {
      brush.drawAt(getDayCenter(layout, { monthIndex, cellIndex }), () =>
        isComplete ? drawCompleteDay(color) : drawRemainingDay(color),
      );
    }
  });
}
