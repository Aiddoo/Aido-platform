import { ACTION_PLAN_LIMITS } from '@aido/api/vocabulary';
import { createTodoCategory } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { createDateKey } from '@src/testing/date-key';

import { createPlannedMemo, createPlannedTodo } from '../__tests__/voice.fixtures';
import {
  getPlannedCategoryId,
  type PlannedTodo,
  PlannedActionPolicy,
  plannedTodoSchema,
} from './planned-action.model';

const { ACTION_TITLE_MAX_LENGTH: TITLE_MAX_LENGTH } = ACTION_PLAN_LIMITS;

describe('plannedTodoSchema', () => {
  const daily: PlannedTodo['repeat'] = { frequency: 'DAILY', end: { type: 'NEVER' } };

  it.each([
    { scenario: '반복에 종료일을 두면', repeat: daily, endDate: '2026-11-07', expected: false },
    { scenario: '종료일이 시작일과 같으면', repeat: null, endDate: '2026-11-05', expected: true },
    {
      scenario: '종료일이 시작일보다 앞서면',
      repeat: null,
      endDate: '2026-11-04',
      expected: false,
    },
  ])('$scenario 받을 수 있는지는 $expected다', ({ repeat, endDate, expected }) => {
    // Given
    const todo = createPlannedTodo({
      startDate: createDateKey('2026-11-05'),
      endDate: createDateKey(endDate),
      repeat,
    });

    // When
    const { success } = plannedTodoSchema.safeParse(todo);

    // Then
    expect(success).toBe(expected);
  });

  it('1.19.0이 남겨 우선순위와 알림 칸이 없는 카드도 기본값으로 읽는다', () => {
    // Given
    const {
      priority: _priority,
      reminderMinutes: _reminderMinutes,
      ...saved
    } = createPlannedTodo();

    // When
    const todo = plannedTodoSchema.parse(saved);

    // Then
    expect(todo).toMatchObject({ priority: 'NONE', reminderMinutes: null });
  });
});

describe('getPlannedCategoryId', () => {
  it.each([
    { scenario: '카테고리를 정한 카드는 그 카테고리', categoryId: 3, expected: 3 },
    { scenario: '카테고리가 없는 카드는 기본 카테고리', categoryId: null, expected: 7 },
  ])('$scenario에 넣는다', ({ categoryId, expected }) => {
    // When
    const result = getPlannedCategoryId(categoryId, 7);

    // Then
    expect(result).toBe(expected);
  });
});

describe('PlannedActionPolicy', () => {
  describe('isTodoAction', () => {
    it('할 일 카드면 true다', () => {
      // When
      const result = PlannedActionPolicy.isTodoAction(createPlannedTodo());

      // Then
      expect(result).toBe(true);
    });

    it('메모 카드면 false다', () => {
      // When
      const result = PlannedActionPolicy.isTodoAction(createPlannedMemo());

      // Then
      expect(result).toBe(false);
    });
  });

  describe('isDuplicateTodo', () => {
    it('이미 있는 할 일과 겹친다고 서버가 짚은 할 일 카드는 중복이다', () => {
      // Given
      const action = createPlannedTodo({ duplicateOfTodoId: 42 });

      // When
      const result = PlannedActionPolicy.isDuplicateTodo(action);

      // Then
      expect(result).toBe(true);
    });

    it('겹치는 할 일이 없으면 중복이 아니다', () => {
      // Given
      const action = createPlannedTodo({ duplicateOfTodoId: null });

      // When
      const result = PlannedActionPolicy.isDuplicateTodo(action);

      // Then
      expect(result).toBe(false);
    });
  });

  describe('toTodo', () => {
    const today = createDateKey('2026-11-05');
    const longLine = '가'.repeat(TITLE_MAX_LENGTH + 1);

    it('할 일 카드는 그대로 둔다', () => {
      // Given
      const action = createPlannedTodo();

      // When
      const result = PlannedActionPolicy.toTodo(action, today);

      // Then
      expect(result).toBe(action);
    });

    it.each([
      {
        scenario: '한 줄 메모는 제목이 있어도 내용이',
        memo: { title: '장보기 메모', content: '우유 사기' },
        expected: '우유 사기',
      },
      {
        scenario: '여러 줄 메모는 메모 제목이',
        memo: { title: '장보기', content: '우유\n계란' },
        expected: '장보기',
      },
      {
        scenario: '제목 한도를 넘는 한 줄 메모는 메모 제목이',
        memo: { title: '장보기', content: longLine },
        expected: '장보기',
      },
      {
        scenario: '제목이 없는 여러 줄 메모는 첫 줄이',
        memo: { title: '', content: '우유\n계란' },
        expected: '우유',
      },
      {
        scenario: '제목이 없고 한도를 넘는 메모는 한도까지 자른 내용이',
        memo: { title: '', content: longLine },
        expected: '가'.repeat(TITLE_MAX_LENGTH),
      },
    ])('$scenario 말한 날 할 일의 제목이 된다', ({ memo, expected }) => {
      // Given
      const action = { ...createPlannedMemo(), ...memo };

      // When
      const result = PlannedActionPolicy.toTodo(action, today);

      // Then
      expect(result).toMatchObject({
        type: 'create-todo',
        actionId: action.actionId,
        title: expected,
        startDate: today,
      });
      expect(plannedTodoSchema.safeParse(result).success).toBe(true);
    });
  });

  describe('withKnownCategory', () => {
    it.each([
      { scenario: '남은 카테고리', categoryId: 1, expected: 1 },
      { scenario: '지워진 카테고리', categoryId: 9, expected: null },
      { scenario: '정하지 않은 카테고리', categoryId: null, expected: null },
    ])('$scenario면 $expected로 둔다', ({ categoryId, expected }) => {
      // Given
      const action = createPlannedTodo({ categoryId });

      // When
      const result = PlannedActionPolicy.withKnownCategory(action, [1, 2]);

      // Then
      expect(result.categoryId).toBe(expected);
    });
  });

  describe('withMatchingCategory', () => {
    const clues = {
      categories: [
        createTodoCategory({ id: 1, name: '업무' }),
        createTodoCategory({ id: 2, name: '운동' }),
      ],
      todos: [],
    };

    it.each([
      { scenario: 'AI가 고른 카테고리는 그대로 두고', categoryId: 1, expected: 1 },
      { scenario: '고르지 못했으면 말에 든 이름을 찾아', categoryId: null, expected: 2 },
    ])('$scenario $expected번에 넣는다', ({ categoryId, expected }) => {
      // Given
      const todo = createPlannedTodo({ title: '운동하기', categoryId });

      // When
      const result = PlannedActionPolicy.withMatchingCategory(todo, clues);

      // Then
      expect(result.categoryId).toBe(expected);
    });
  });

  describe('getIdentity', () => {
    it('고르지 않은 우선순위와 알림은 빼 1.19.0이 남긴 지문과 같다', () => {
      // Given
      const {
        priority: _priority,
        reminderMinutes: _reminderMinutes,
        ...old
      } = createPlannedTodo();

      // When
      const identity = PlannedActionPolicy.getIdentity(createPlannedTodo());

      // Then
      expect(JSON.stringify(identity)).toBe(JSON.stringify(old));
    });

    it('고른 우선순위와 알림은 다른 할 일로 가른다', () => {
      // Given
      const todo = createPlannedTodo({ priority: 'HIGH', reminderMinutes: [] });

      // When
      const identity = PlannedActionPolicy.getIdentity(todo);

      // Then
      expect(identity).toMatchObject({ priority: 'HIGH', reminderMinutes: [] });
    });
  });
});
