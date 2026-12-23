import {
  findAvailableReminderMinutes,
  findReminderMinutes,
  getMaxReminderMinutes,
  isReminderTurnedOff,
  isPastReminder,
} from './todo-reminder.model';

describe('findReminderMinutes', () => {
  it.each([
    ['2026-12-18T09:00:00+09:00', 'Asia/Seoul', 8, 35, 25],
    ['2026-12-18T00:10:00+09:00', 'Asia/Seoul', 23, 45, 25],
    ['2026-12-18T09:00:00+09:00', 'Asia/Seoul', 7, 0, 120],
    ['2026-12-18T09:00:00+09:00', 'Asia/Seoul', 6, 59, null],
    ['2026-12-18T09:00:00+09:00', 'Asia/Seoul', 9, 0, null],
    ['2026-03-08T03:15:00-04:00', 'America/New_York', 1, 45, 30],
    ['2026-03-08T03:15:00-04:00', 'America/New_York', 2, 45, null],
    ['2026-11-01T02:05:00-05:00', 'America/New_York', 1, 55, 10],
  ] as const)(
    '%s (%s) 기준 %i:%i 알림의 실제 간격과 범위를 확인한다',
    (start, timezone, hour, minute, expected) => {
      // Given
      const startsAtMs = Date.parse(start);
      // When
      const minutes = findReminderMinutes(startsAtMs, { hour, minute }, timezone);
      // Then
      expect(minutes).toBe(expected);
    },
  );
});

describe('findAvailableReminderMinutes', () => {
  it.each([
    { start: '09:00', recurring: false, selected: [], expected: null },
    { start: '09:01', recurring: false, selected: [], expected: null },
    { start: '09:02', recurring: false, selected: [], expected: 1 },
    { start: '09:02', recurring: false, selected: [1], expected: null },
    { start: '09:03', recurring: false, selected: [2], expected: 1 },
    { start: '09:00', recurring: true, selected: [60], expected: 10 },
    { start: '12:00', recurring: false, selected: [30, 10], expected: null },
  ])(
    '9시 기준 $start 시작, 반복 $recurring, 기존 $selected일 때 추가 가능한 알림',
    ({ start, recurring, selected, expected }) => {
      // Given
      const startsAt = Date.parse('2026-12-18T' + start + ':00Z');
      const now = Date.parse('2026-12-18T09:00:00Z');
      // When
      const max = getMaxReminderMinutes(startsAt, now, recurring);
      const available = findAvailableReminderMinutes(selected, max);
      // Then
      expect(available).toBe(expected);
    },
  );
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
    const isPast = isPastReminder(startsAtMs, 30, nowMs);

    // Then
    // 9시에서 30분을 뺀 8시 30분부터 지난 알림이다
    expect(isPast).toBe(expected);
  });
});
