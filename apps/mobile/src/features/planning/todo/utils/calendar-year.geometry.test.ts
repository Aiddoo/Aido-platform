import { range } from 'es-toolkit';

import { getCalendarYearLayout, getDayCenter, getMonthOrigin } from './calendar-year.geometry';

const PHONE = { pageWidth: 402, fontScaleRatio: 1 };

describe('getCalendarYearLayout', () => {
  it.each([
    { name: '보통 폰', input: PHONE, columnCount: 3 },
    { name: '안쪽 폭이 딱 330', input: { pageWidth: 362, fontScaleRatio: 1 }, columnCount: 3 },
    { name: '안쪽 폭이 329', input: { pageWidth: 361, fontScaleRatio: 1 }, columnCount: 2 },
    { name: '글자가 1.1배', input: { pageWidth: 402, fontScaleRatio: 1.1 }, columnCount: 3 },
    { name: '아주 큰 글자', input: { pageWidth: 402, fontScaleRatio: 1.25 }, columnCount: 2 },
  ])('$name에서는 달을 $columnCount개씩 놓고 열두 달이 폭과 높이 안에 든다', (testCase) => {
    // When
    const layout = getCalendarYearLayout(testCase.input);
    const origins = range(12).map((monthIndex) => getMonthOrigin(layout, monthIndex));

    // Then
    expect(layout.columnCount).toBe(testCase.columnCount);
    expect(
      origins.every(
        ({ x, y }) =>
          0 <= x &&
          x + layout.monthWidth <= testCase.input.pageWidth &&
          y + layout.monthHeight <= layout.monthsHeight,
      ),
    ).toBe(true);
  });

  it('여섯 주에 걸친 달의 마지막 날도 자기 달의 높이 안에 있다', () => {
    // Given
    const layout = getCalendarYearLayout(PHONE);
    const lastCellIndex = 6 + 30;

    // When
    const center = getDayCenter(layout, { monthIndex: 7, cellIndex: lastCellIndex });

    // Then
    const { y } = getMonthOrigin(layout, 7);
    expect(center.y + layout.cellWidth / 2).toBeLessThanOrEqual(y + layout.monthHeight);
  });
});
