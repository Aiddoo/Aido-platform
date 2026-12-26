import '@src/shared/i18n/init';
import { createParentTodo, createSubTodo } from '../__tests__/sub-todo.fixtures';
import { getScheduleSpokenLabel, getTodoRowLabel } from './todo-row.view-model';

const PLAIN_OPTIONS = { timeLabel: null, isReminderSilent: false, language: 'ko' };

const WEEKDAY_REPEAT = {
  frequency: 'WEEKLY',
  interval: 1,
  weekdays: ['MON', 'THU'],
  end: { type: 'NEVER' },
} as const;

describe('getTodoRowLabel', () => {
  it('정할 것이 없는 할 일은 제목만 읽는다', () => {
    // Given
    const todo = createParentTodo({ title: '우유 사기' });

    // When
    const label = getTodoRowLabel(todo, PLAIN_OPTIONS);

    // Then
    expect(label).toBe('우유 사기');
  });

  it('제목·우선순위·시간·알림 꺼짐·반복·공개 범위·하위 할 일을 보이는 차례로 읽는다', () => {
    // Given
    const todo = createParentTodo({
      title: '주간 보고',
      priority: 'HIGH',
      visibility: 'PRIVATE',
      recurrenceGroupId: 'group-1',
      repeat: { ...WEEKDAY_REPEAT, weekdays: [...WEEKDAY_REPEAT.weekdays] },
      subTodos: [createSubTodo({ id: 1, completed: true }), createSubTodo({ id: 2 })],
    });

    // When
    const label = getTodoRowLabel(todo, {
      timeLabel: '오전 9:00',
      isReminderSilent: true,
      language: 'ko',
    });

    // Then
    expect(label).toBe(
      '주간 보고, 우선순위, P1 높음, 오전 9:00, 알림 꺼짐, 매주 월, 목 반복, 나만 보기, 하위 할 일 2개 중 1개 완료',
    );
  });
});

describe('getScheduleSpokenLabel', () => {
  it('종일이면 알림이 꺼져 있어도 알림을 읽지 않는다', () => {
    // When
    const label = getScheduleSpokenLabel({
      ...PLAIN_OPTIONS,
      isReminderSilent: true,
      repeat: null,
      isRepeating: false,
    });

    // Then
    expect(label).toBe('');
  });

  it('규칙을 잃은 옛 반복은 반복이라고만 읽는다', () => {
    // When
    const label = getScheduleSpokenLabel({ ...PLAIN_OPTIONS, repeat: null, isRepeating: true });

    // Then
    expect(label).toBe('반복');
  });
});
