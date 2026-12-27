import { toDateKey } from '@src/shared/date/zoned';
import { createDateKey } from '@src/testing/date-key';

import {
  createWidgetDaySnapshot,
  createWidgetSnapshot,
} from '../__tests__/widget-snapshot.fixtures';
import { WidgetSnapshotDayPolicy, WidgetSnapshotPolicy } from './widget-snapshot.model';

describe('WidgetSnapshotPolicy', () => {
  describe('isLoggedOut', () => {
    it('첫 day가 loggedOut이면 로그아웃 스냅샷이다', () => {
      // Given
      const snapshot = createWidgetSnapshot({ state: 'loggedOut' });

      // When
      const result = WidgetSnapshotPolicy.isLoggedOut(snapshot);

      // Then
      expect(result).toBe(true);
    });

    it.each(['data', 'empty'] as const)('첫 day가 %s면 로그인한 스냅샷이다', (state) => {
      // Given
      const snapshot = createWidgetSnapshot({ state });

      // When
      const result = WidgetSnapshotPolicy.isLoggedOut(snapshot);

      // Then
      expect(result).toBe(false);
    });

    it('로그아웃은 첫 day로만 판단한다', () => {
      // Given
      const snapshot = createWidgetSnapshot({ state: 'data' }, { state: 'loggedOut' });

      // When
      const result = WidgetSnapshotPolicy.isLoggedOut(snapshot);

      // Then
      expect(result).toBe(false);
    });
  });

  describe('getDay', () => {
    it('오늘 key와 같은 day의 상태를 그대로 표시한다', () => {
      // Given
      const snapshot = createWidgetSnapshot({}, { state: 'empty', totalTodos: 0 });

      // When
      const { day, status } = WidgetSnapshotPolicy.getDay(snapshot, createDateKey('2026-07-12'));

      // Then
      expect(day.date).toBe('2026-07-12');
      expect(status).toBe('data');
    });

    it('서울 23:59:59에는 오늘, 00:00:00에는 저장해 둔 내일 day를 고른다', () => {
      // Given
      const snapshot = createWidgetSnapshot({}, { state: 'empty', totalTodos: 0 });
      const beforeMidnight = toDateKey(new Date('2026-07-12T14:59:59.000Z'), 'Asia/Seoul');
      const atMidnight = toDateKey(new Date('2026-07-12T15:00:00.000Z'), 'Asia/Seoul');

      // When
      const before = WidgetSnapshotPolicy.getDay(snapshot, beforeMidnight);
      const after = WidgetSnapshotPolicy.getDay(snapshot, atMidnight);

      // Then
      expect([before.day.date, before.status]).toEqual(['2026-07-12', 'data']);
      expect([after.day.date, after.status]).toEqual(['2026-07-13', 'empty']);
    });

    it('저장한 어느 day와도 날짜가 맞지 않으면 stale을 표시한다', () => {
      // Given
      const snapshot = createWidgetSnapshot({}, {});

      // When
      const { status } = WidgetSnapshotPolicy.getDay(snapshot, createDateKey('2026-07-14'));

      // Then
      expect(status).toBe('stale');
    });

    it('loggedOut 스냅샷은 날짜가 지나도 loggedOut을 유지한다', () => {
      // Given
      const snapshot = createWidgetSnapshot({
        state: 'loggedOut',
        date: createDateKey('2026-07-01'),
      });

      // When
      const { status } = WidgetSnapshotPolicy.getDay(snapshot, createDateKey('2026-07-12'));

      // Then
      expect(status).toBe('loggedOut');
    });
  });

  describe('getDayForOwner', () => {
    it('소유자를 모르는 개인 목록은 오늘 day가 있어도 stale을 표시한다', () => {
      // Given
      const snapshot = createWidgetSnapshot({});

      // When
      const { status } = WidgetSnapshotPolicy.getDayForOwner(
        snapshot,
        createDateKey('2026-07-12'),
        null,
      );

      // Then
      expect(status).toBe('stale');
    });

    it('소유자를 모르는 loggedOut 스냅샷은 loggedOut을 유지한다', () => {
      // Given
      const snapshot = createWidgetSnapshot({ state: 'loggedOut' });

      // When
      const { status } = WidgetSnapshotPolicy.getDayForOwner(
        snapshot,
        createDateKey('2026-07-12'),
        null,
      );

      // Then
      expect(status).toBe('loggedOut');
    });

    it('소유자가 있으면 오늘 key와 같은 day를 고른다', () => {
      // Given
      const snapshot = createWidgetSnapshot({});

      // When
      const { day, status } = WidgetSnapshotPolicy.getDayForOwner(
        snapshot,
        createDateKey('2026-07-12'),
        'user-1',
      );

      // Then
      expect([day.date, status]).toEqual(['2026-07-12', 'data']);
    });
  });
});

function createTodo(title: string, completed: boolean, scheduledLocalTime: string | null) {
  return { id: 1, title, completed, categoryColor: '#FF6B43', scheduledLocalTime };
}

describe('WidgetSnapshotDayPolicy', () => {
  describe('getRemaining', () => {
    it.each([
      { totalTodos: 99, completedTodos: 0, expected: { count: 99, isOverLimit: false } },
      { totalTodos: 100, completedTodos: 0, expected: { count: 99, isOverLimit: true } },
      { totalTodos: 100, completedTodos: 1, expected: { count: 99, isOverLimit: false } },
      { totalTodos: 1, completedTodos: 2, expected: { count: 0, isOverLimit: false } },
    ])(
      '$totalTodos개 가운데 $completedTodos개를 끝내면 $expected다',
      ({ totalTodos, completedTodos, expected }) => {
        // Given
        const day = createWidgetDaySnapshot({ totalTodos, completedTodos });

        // When
        const remaining = WidgetSnapshotDayPolicy.getRemaining(day);

        // Then
        expect(remaining).toEqual(expected);
      },
    );
  });

  describe('isAllDone', () => {
    it.each([
      { totalTodos: 0, completedTodos: 0, expected: false },
      { totalTodos: 3, completedTodos: 2, expected: false },
      { totalTodos: 3, completedTodos: 3, expected: true },
    ])(
      '$totalTodos개 가운데 $completedTodos개를 끝내면 $expected다',
      ({ totalTodos, completedTodos, expected }) => {
        // Given
        const day = createWidgetDaySnapshot({ totalTodos, completedTodos });

        // When
        const isAllDone = WidgetSnapshotDayPolicy.isAllDone(day);

        // Then
        expect(isAllDone).toBe(expected);
      },
    );
  });

  describe('getTodosInOrder', () => {
    it('남은 것을 시각이 이른 순서로, 시각이 없는 것은 그 뒤에, 끝낸 것은 맨 뒤에 둔다', () => {
      // Given
      const day = createWidgetDaySnapshot({
        topTodos: [
          createTodo('끝낸 아침', true, '07:00'),
          createTodo('시각 없음 1', false, null),
          createTodo('저녁', false, '19:30'),
          createTodo('시각 없음 2', false, null),
          createTodo('아침', false, '09:00'),
        ],
      });

      // When
      const todos = WidgetSnapshotDayPolicy.getTodosInOrder(day);

      // Then
      expect(todos.map((todo) => todo.title)).toEqual([
        '아침',
        '저녁',
        '시각 없음 1',
        '시각 없음 2',
        '끝낸 아침',
      ]);
    });
  });

  describe('getCompleteDates', () => {
    it('다 한 날만 고르고 할 일이 남은 날은 뺀다', () => {
      // Given
      const day = createWidgetDaySnapshot({
        completions: [
          { date: createDateKey('2026-07-01'), status: 'complete' },
          { date: createDateKey('2026-07-02'), status: 'remaining' },
        ],
      });

      // When
      const dates = WidgetSnapshotDayPolicy.getCompleteDates(day);

      // Then
      expect(dates).toEqual(['2026-07-01']);
    });
  });
});
