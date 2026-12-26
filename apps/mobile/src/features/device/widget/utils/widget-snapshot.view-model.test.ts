import { createDateKey } from '@src/testing/date-key';

import {
  createWidgetSnapshotContext,
  createWidgetSummary,
  echoTranslate,
} from '../__tests__/widget-snapshot.fixtures';
import { getWidgetSnapshotStrings, getWidgetWeek } from './widget-snapshot.view-model';

describe('getWidgetWeek', () => {
  it('다 한 날은 완료 기록으로, 오늘은 방금 받은 요약으로 정한다', () => {
    // Given
    const summary = createWidgetSummary({ date: createDateKey('2026-07-15'), isComplete: false });
    const context = createWidgetSnapshotContext({
      completions: [
        { date: createDateKey('2026-07-13'), status: 'complete' },
        { date: createDateKey('2026-07-14'), status: 'remaining' },
        { date: createDateKey('2026-07-15'), status: 'complete' },
      ],
    });

    // When
    const week = getWidgetWeek(summary, context);

    // Then
    expect(week.days.map((day) => day.date)).toEqual([
      '2026-07-12',
      '2026-07-13',
      '2026-07-14',
      '2026-07-15',
      '2026-07-16',
      '2026-07-17',
      '2026-07-18',
    ]);
    expect(week.days.filter((day) => day.isComplete).map((day) => day.date)).toEqual([
      '2026-07-13',
    ]);
    expect(week.days[0]?.weekdayLabel).toBe('일');
    expect(week.days.map((day) => day.dayLabel)).toEqual([
      '12',
      '13',
      '14',
      '15',
      '16',
      '17',
      '18',
    ]);
    expect(week.rangeLabel).toBe('07.12 ~ 07.18');
    expect(week.days[3]?.hasTodos).toBe(true);
  });

  it('주간 조회가 실패해도 오늘 요약과 달력 날짜를 표시한다', () => {
    // Given
    const summary = createWidgetSummary({
      date: createDateKey('2026-12-31'),
      totalTodos: 2,
      isComplete: true,
    });

    // When
    const week = getWidgetWeek(summary, createWidgetSnapshotContext({ locale: 'en' }));

    // Then
    expect(week.days[0]?.date).toBe('2026-12-27');
    expect(week.days[6]?.date).toBe('2027-01-02');
    expect(week.days[0]?.weekdayLabel).toBe('Sun');
    expect(week.days.filter((day) => day.isComplete).map((day) => day.date)).toEqual([
      '2026-12-31',
    ]);
    expect(week.rangeLabel).toBe('12.27 – 01.02');
  });

  it('월을 걸친 주는 수요일이 속한 달과 주차를 앱 달력과 같은 글자로 제목에 쓴다', () => {
    // Given
    const summary = createWidgetSummary({ date: createDateKey('2026-10-01') });

    // When
    const week = getWidgetWeek(summary, createWidgetSnapshotContext());

    // Then
    expect(week.days[0]?.date).toBe('2026-09-27');
    // 9월 27일~10월 3일 주의 수요일은 9월 30일이다
    expect(week.title).toBe('9월 5주차');
  });

  it.each([
    { date: '2026-12-31', title: '12월 5주차' },
    { date: '2027-01-01', title: '2026년 12월 5주차' },
    { date: '2027-01-02', title: '2026년 12월 5주차' },
    { date: '2027-01-03', title: '1월 1주차' },
  ])(
    '오늘이 $date이면 앱 달력과 같이 주차 달의 해가 올해가 아닐 때만 연도를 붙여 $title이다',
    ({ date, title }) => {
      // Given
      const summary = createWidgetSummary({ date: createDateKey(date) });

      // When
      const week = getWidgetWeek(summary, createWidgetSnapshotContext());

      // Then
      expect(week.title).toBe(title);
    },
  );
});

describe('getWidgetSnapshotStrings', () => {
  it('문자열을 t로 구워 담는다 (카운트·퍼센트·스트릭 보간)', () => {
    // When
    const strings = getWidgetSnapshotStrings(echoTranslate, createWidgetSummary());

    // Then
    expect(strings.progressTitle).toBe('widget:progress.title');
    expect(strings.percentLabel).toBe('widget:progress.percent({"rate":60})');
    expect(strings.streakLabel).toBe('widget:progress.streak({"count":12})');
    expect(strings.compactStreakLabel).toBe('widget:progress.compactStreak({"count":12})');
  });

  it('완료율은 반올림해 보간한다', () => {
    // Given
    const summary = createWidgetSummary({ completionRate: 33.333 });

    // When
    const strings = getWidgetSnapshotStrings(echoTranslate, summary);

    // Then
    expect(strings.percentLabel).toBe('widget:progress.percent({"rate":33})');
  });

  it('위젯이 채우는 수는 {count} 자리를 남긴 채 굽는다', () => {
    // When
    const strings = getWidgetSnapshotStrings(echoTranslate, createWidgetSummary());

    // Then
    // 렌더 시점에 위젯이 {count}를 실제 초과분으로 치환한다
    expect(strings.moreLabelTemplate).toBe('widget:list.more({"overflow":"{count}"})');
    expect(strings.remainingTemplate).toBe('widget:progress.remaining({"remaining":"{count}"})');
    expect(strings.completeDaysTemplate).toBe('widget:calendar.completeDays({"days":"{count}"})');
  });
});
