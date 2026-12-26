import { MINUTE_MS } from '@src/shared/constants/time-units';
import { toTimeOfDay } from '@src/shared/date/time-of-day';

import {
  findAvailableReminderMinutes,
  findReminderMinutes,
  getMaxReminderMinutes,
  isReminderTurnedOff,
  isPastReminder,
} from './todo-reminder.model';

describe('findReminderMinutes', () => {
  it.each([
    ['시작 전 시각이면 그 간격이다', '2026-12-18T09:00:00+09:00', 'Asia/Seoul', '08:35', 25],
    [
      '자정을 넘은 시작은 전날 시각을 고른다',
      '2026-12-18T00:10:00+09:00',
      'Asia/Seoul',
      '23:45',
      25,
    ],
    ['두 시간 전까지는 고를 수 있다', '2026-12-18T09:00:00+09:00', 'Asia/Seoul', '07:00', 120],
    ['두 시간을 넘으면 고를 수 없다', '2026-12-18T09:00:00+09:00', 'Asia/Seoul', '06:59', null],
    ['시작과 같은 시각은 고를 수 없다', '2026-12-18T09:00:00+09:00', 'Asia/Seoul', '09:00', null],
    [
      '시계가 건너뛴 시간은 간격에서 뺀다',
      '2026-03-08T03:15:00-04:00',
      'America/New_York',
      '01:45',
      30,
    ],
    [
      '시계가 건너뛴 시각은 고를 수 없다',
      '2026-03-08T03:15:00-04:00',
      'America/New_York',
      '02:45',
      null,
    ],
    [
      '겹치는 시각은 시작에 가까운 쪽이다',
      '2026-11-01T02:05:00-05:00',
      'America/New_York',
      '01:55',
      10,
    ],
  ])('%s', (_case, start, timezone, time, expected) => {
    // Given
    const startsAtMs = Date.parse(start);

    // When
    const minutes = findReminderMinutes(startsAtMs, toTimeOfDay(time), timezone);

    // Then
    expect(minutes).toBe(expected);
  });
});

describe('getMaxReminderMinutes', () => {
  const NOW_MS = Date.parse('2026-12-18T09:00:00Z');

  it.each([
    { name: '121분 남았으면', leftMs: 121 * MINUTE_MS, isRecurring: false, expected: 120 },
    { name: '120분 남았으면', leftMs: 120 * MINUTE_MS, isRecurring: false, expected: 119 },
    { name: '1분 30초 남았으면', leftMs: 1.5 * MINUTE_MS, isRecurring: false, expected: 1 },
    { name: '1분 남았으면', leftMs: MINUTE_MS, isRecurring: false, expected: 0 },
    { name: '이미 시작했으면', leftMs: -MINUTE_MS, isRecurring: false, expected: 0 },
    { name: '이미 시작했어도 반복이면', leftMs: -MINUTE_MS, isRecurring: true, expected: 120 },
  ])('$name $expected분 전까지 고를 수 있다', ({ leftMs, isRecurring, expected }) => {
    // When
    const maxMinutes = getMaxReminderMinutes({
      startsAtMs: NOW_MS + leftMs,
      nowMs: NOW_MS,
      isRecurring,
    });

    // Then
    expect(maxMinutes).toBe(expected);
  });

  it('가장 긴 알림은 아직 지나지 않았고 1분 더 길면 지난 알림이다', () => {
    // Given
    const startsAtMs = NOW_MS + 45 * MINUTE_MS;
    const maxMinutes = getMaxReminderMinutes({ startsAtMs, nowMs: NOW_MS, isRecurring: false });

    // When
    const isLongestPast = isPastReminder({ startsAtMs, minutes: maxMinutes, nowMs: NOW_MS });
    const isLongerPast = isPastReminder({ startsAtMs, minutes: maxMinutes + 1, nowMs: NOW_MS });

    // Then
    expect(isLongestPast).toBe(false);
    expect(isLongerPast).toBe(true);
  });
});

describe('findAvailableReminderMinutes', () => {
  it.each([
    {
      name: '고를 수 있는 시간이 없으면 더할 수 없다',
      selected: [],
      maxMinutes: 0,
      expected: null,
    },
    {
      name: '기본 알림보다 짧게 남았으면 가장 긴 것을 고른다',
      selected: [],
      maxMinutes: 1,
      expected: 1,
    },
    { name: '남은 것을 이미 골랐으면 더할 수 없다', selected: [1], maxMinutes: 1, expected: null },
    { name: '가장 긴 것을 골랐으면 그다음을 고른다', selected: [2], maxMinutes: 2, expected: 1 },
    { name: '고르지 않은 기본 알림을 먼저 고른다', selected: [60], maxMinutes: 120, expected: 10 },
    { name: '두 개를 골랐으면 더할 수 없다', selected: [30, 10], maxMinutes: 120, expected: null },
  ])('$name', ({ selected, maxMinutes, expected }) => {
    // When
    const available = findAvailableReminderMinutes(selected, maxMinutes);

    // Then
    expect(available).toBe(expected);
  });
});

describe('isReminderTurnedOff', () => {
  it.each([
    { name: '빈 배열', reminderMinutes: [], expected: true },
    { name: '고른 알림', reminderMinutes: [10], expected: false },
    { name: '기본 알림(null)', reminderMinutes: null, expected: false },
    { name: '아직 고르지 않음', reminderMinutes: undefined, expected: false },
  ])('$name이면 알림을 껐는지가 $expected다', ({ reminderMinutes, expected }) => {
    // When
    const isOff = isReminderTurnedOff(reminderMinutes);

    // Then
    expect(isOff).toBe(expected);
  });
});

describe('isPastReminder', () => {
  it.each([
    { now: '08:29:59', expected: false },
    { now: '08:30:00', expected: true },
    { now: '08:30:01', expected: true },
  ])('9시 시작 30분 전 알림은 $now에 지났는지가 $expected다', ({ now, expected }) => {
    // Given
    const startsAtMs = Date.parse('2026-12-18T09:00:00Z');
    const nowMs = Date.parse(`2026-12-18T${now}Z`);

    // When
    const isPast = isPastReminder({ startsAtMs, minutes: 30, nowMs });

    // Then
    // 9시에서 30분을 뺀 8시 30분부터 지난 알림이다
    expect(isPast).toBe(expected);
  });
});
