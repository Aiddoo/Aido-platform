import { createDateKey } from '@src/testing/date-key';

import { createWidgetDay } from '../__tests__/widget-snapshot.fixtures';
import type { WidgetDay } from '../schemas/widget-day-payload.schema';
import { getWidgetYearCompleteDates, getYearWidgetView } from './year-widget.view-model';

function getYear(day: WidgetDay) {
  const view = getYearWidgetView(day, day.state, 'aido');
  if (view == null) {
    throw new Error('한 해 기록이 있는 날이어야 한다');
  }
  return view;
}

describe('getWidgetYearCompleteDates', () => {
  it('그해만 남기고 그날은 한 해 조회보다 새것인 요약으로 정한다', () => {
    // Given
    const completeDates = ['2025-12-31', '2026-01-02', '2026-07-12'].map(createDateKey);

    // When
    const unfinished = getWidgetYearCompleteDates(
      { date: createDateKey('2026-07-12'), isComplete: false },
      completeDates,
    );
    const finished = getWidgetYearCompleteDates(
      { date: createDateKey('2026-07-12'), isComplete: true },
      completeDates,
    );

    // Then
    expect(unfinished).toEqual(['2026-01-02']);
    expect(finished).toEqual(['2026-01-02', '2026-07-12']);
  });
});

describe('getYearWidgetView', () => {
  it('열두 달을 이름과 함께 그리고 이번 달만 표시한다', () => {
    // When
    const { months, countLabel, caption } = getYear(createWidgetDay());

    // Then
    expect(months).toHaveLength(12);
    expect(months.filter(({ isCurrent }) => isCurrent).map(({ label }) => label)).toEqual(['7월']);
    expect([countLabel, caption]).toEqual(['127일', '올해 다 한 날']);
  });

  it('이번 달은 지난날·앞날·다 한 날로 나누고 오늘을 고리로 두른다', () => {
    // Given
    // 2026년 7월은 수요일에 시작해 1일이 넷째 칸이다
    const day = createWidgetDay({
      date: createDateKey('2026-07-03'),
      yearCompleteDates: [createDateKey('2026-07-02'), createDateKey('2026-07-03')],
    });

    // When
    const layers = getYear(day).months[6]?.layers;

    // Then
    expect(layers?.map(({ tone }) => tone)).toEqual(['past', 'upcoming', 'complete', 'today']);
    expect(layers?.map(({ cells }) => cells.slice(0, 3))).toEqual([[3], [6, 7, 8], [4, 5], [5]]);
    expect(layers?.[1]?.cells).toHaveLength(28);
  });

  it.each([
    { date: '2026-01-03', recentMonthIndex: 0 },
    { date: '2026-06-30', recentMonthIndex: 0 },
    { date: '2026-07-01', recentMonthIndex: 1 },
    { date: '2026-12-31', recentMonthIndex: 6 },
  ])('$date에는 여섯 달이 $recentMonthIndex째 달부터 보인다', ({ date, recentMonthIndex }) => {
    // Given
    const day = createWidgetDay({ date: createDateKey(date) });

    // When
    const view = getYear(day);

    // Then
    expect(view.recentMonthIndex).toBe(recentMonthIndex);
  });

  it('한 해 기록을 아직 받지 못했으면 덜 센 수를 보이지 않게 그리지 않는다', () => {
    // Given
    const day = createWidgetDay({ yearCompleteDates: null });

    // When
    const view = getYearWidgetView(day, 'data', 'aido');

    // Then
    expect(view).toBeNull();
  });

  it.each([
    ['stale', '새 하루예요'],
    ['loggedOut', '반가워요'],
  ] as const)('%s면 한 해 기록이 없어도 안내를 전한다', (status, title) => {
    // Given
    const day = createWidgetDay({ yearCompleteDates: null });

    // When
    const view = getYearWidgetView(day, status, 'aido');

    // Then
    expect(view).toMatchObject({ notice: { kind: status, title }, months: [] });
  });
});
