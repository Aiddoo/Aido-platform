import { CALENDAR_ROW_METRICS, getCalendarCellWidth, getMarkScale } from './calendar-grid.geometry';

const MARK_WIDTH = 30;

describe('getMarkScale', () => {
  it.each([
    { name: '폭 320 화면', pageWidth: 320 },
    { name: 'iPad 왼쪽 칸', pageWidth: 400 },
    { name: '접은 Duo의 좁은 칸', pageWidth: 236 },
  ])('$name에서도 표시가 날짜 칸보다 넓지 않다', ({ pageWidth }) => {
    // Given
    const cellWidth = getCalendarCellWidth(pageWidth);

    // When
    const scales = [getMarkScale('week', cellWidth), getMarkScale('month', cellWidth)];

    // Then
    expect(scales.every((scale) => 0 < scale && MARK_WIDTH * scale < cellWidth)).toBe(true);
  });

  it('칸이 넓어도 정한 크기보다 커지지 않는다', () => {
    // When
    const scale = getMarkScale('week', getCalendarCellWidth(800));

    // Then
    expect(scale).toBe(CALENDAR_ROW_METRICS.week.maxMarkScale);
  });
});
