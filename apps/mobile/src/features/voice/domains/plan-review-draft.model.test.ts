import { createDateKey } from '@src/testing/date-key';
import { ZodError } from 'zod';

import { createPlannedMemo, createPlannedTodo, createVoicePlan } from '../__tests__/voice.fixtures';
import {
  createDraftVoicePlan,
  createPlanReviewDraft,
  type PlanReviewDraft,
  PlanReviewDraftPolicy,
  planReviewDraftSchema,
  type SelectablePlannedAction,
} from './plan-review-draft.model';
import { type VoicePlan, voicePlanIdSchema } from './voice-plan.model';

function createDraft(actions: SelectablePlannedAction[], omittedTodoCount = 0): PlanReviewDraft {
  return { omittedTodoCount, form: { actions } };
}

describe('createPlanReviewDraft', () => {
  it('이미 있는 할 일만 꺼 두고 새 할 일과 메모는 골라 둔 채 시작한다', () => {
    // Given
    const plan = {
      ...createVoicePlan(
        createPlannedTodo({ actionId: 'a1', duplicateOfTodoId: 9 }),
        createPlannedTodo({ actionId: 'a2' }),
        createPlannedMemo(),
      ),
      omittedTodoCount: 2,
    };

    // When
    const draft = createPlanReviewDraft(plan);

    // Then
    expect(draft.omittedTodoCount).toBe(2);
    expect(draft.form.actions.map(({ actionId, isSelected }) => [actionId, isSelected])).toEqual([
      ['a1', false],
      ['a2', true],
      ['m1', true],
    ]);
  });
});

describe('createDraftVoicePlan', () => {
  it('초안에서 고친 카드로 계획을 다시 만들고 고름 표시는 계획에 남기지 않는다', () => {
    // Given
    const draft = createDraft(
      [
        { ...createPlannedTodo({ actionId: 'a1', title: '영양제 두 알 먹기' }), isSelected: false },
        { ...createPlannedMemo(), isSelected: true },
      ],
      1,
    );
    const identity: Pick<VoicePlan, 'planId' | 'source'> = {
      planId: voicePlanIdSchema.parse('plan-9'),
      source: 'voice-note',
    };

    // When
    const plan = createDraftVoicePlan(identity, draft);

    // Then
    expect(plan).toEqual({
      ...identity,
      actions: [
        createPlannedTodo({ actionId: 'a1', title: '영양제 두 알 먹기' }),
        createPlannedMemo(),
      ],
      omittedTodoCount: 1,
    });
  });

  it('서버 계획으로 만든 초안을 그대로 되돌리면 처음 계획과 같다', () => {
    // Given
    const original = createVoicePlan(
      createPlannedTodo({ actionId: 'a1', duplicateOfTodoId: 9 }),
      createPlannedMemo(),
    );

    // When
    const restored = createDraftVoicePlan(original, createPlanReviewDraft(original));

    // Then
    expect(restored).toEqual(original);
  });
});

describe('PlanReviewDraftPolicy', () => {
  describe('getTodoCount', () => {
    it('고르지 않은 할 일도 세고 메모는 세지 않는다', () => {
      // Given
      const draft = createDraft([
        { ...createPlannedTodo({ actionId: 'a1' }), isSelected: true },
        { ...createPlannedTodo({ actionId: 'a2' }), isSelected: false },
        { ...createPlannedMemo(), isSelected: true },
      ]);

      // When
      const count = PlanReviewDraftPolicy.getTodoCount(draft);

      // Then
      expect(count).toBe(2);
    });
  });

  describe('getTodoCount: 메모 카드', () => {
    it.each([
      ['메모 카드뿐이면 할 일 하나로 센다', [{ ...createPlannedMemo(), isSelected: true }], 1],
      ['카드가 없으면 0이다', [], 0],
    ])('%s', (_case, actions: SelectablePlannedAction[], expected) => {
      // When
      const count = PlanReviewDraftPolicy.getTodoCount(createDraft(actions));

      // Then
      expect(count).toBe(expected);
    });
  });

  describe('withoutMemos', () => {
    const today = createDateKey('2026-11-05');

    it('할 일이 있으면 메모 카드만 빼고 담지 못한 할 일로 세지 않는다', () => {
      // Given
      const todo = { ...createPlannedTodo(), isSelected: false };
      const draft = createDraft([todo, { ...createPlannedMemo(), isSelected: true }]);

      // When
      const next = PlanReviewDraftPolicy.withoutMemos(draft, today);

      // Then
      expect(next).toEqual({ omittedTodoCount: draft.omittedTodoCount, form: { actions: [todo] } });
    });

    it('메모 카드뿐이면 말한 날의 할 일 하나로 바꾼다', () => {
      // Given
      const draft = createDraft([{ ...createPlannedMemo(), isSelected: false }]);

      // When
      const next = PlanReviewDraftPolicy.withoutMemos(draft, today);

      // Then
      expect(next.form.actions).toEqual([
        expect.objectContaining({
          type: 'create-todo',
          title: '내용',
          startDate: today,
          isSelected: true,
        }),
      ]);
    });
  });

  describe('withPastTodosDeselected', () => {
    const today = createDateKey('2026-11-05');
    const everyDay = { frequency: 'DAILY', end: { type: 'NEVER' } };

    it.each([
      ['어제 할 일은 끈다', { startDate: '2026-11-04' }, false],
      ['오늘 할 일은 켜 둔다', { startDate: '2026-11-05' }, true],
      ['어제 시작해 오늘 끝나면 켜 둔다', { startDate: '2026-11-04', endDate: '2026-11-05' }, true],
      ['어제 시작한 반복은 켜 둔다', { startDate: '2026-11-04', repeat: everyDay }, true],
    ])('%s', (_case, overrides, expected) => {
      // Given
      const draft = planReviewDraftSchema.parse({
        omittedTodoCount: 0,
        form: { actions: [{ ...createPlannedTodo(), ...overrides, isSelected: true }] },
      });

      // When
      const next = PlanReviewDraftPolicy.withPastTodosDeselected(draft, today);

      // Then
      expect(next.form.actions.map(({ isSelected }) => isSelected)).toEqual([expected]);
    });
  });

  describe('withKnownCategories', () => {
    it('지워진 카테고리만 비우고 고른 것과 나머지 카드는 그대로 둔다', () => {
      // Given
      const draft = createDraft(
        [
          { ...createPlannedTodo({ actionId: 'a1', categoryId: 9 }), isSelected: false },
          { ...createPlannedTodo({ actionId: 'a2', categoryId: 2 }), isSelected: true },
          { ...createPlannedMemo(), isSelected: true },
        ],
        1,
      );

      // When
      const result = PlanReviewDraftPolicy.withKnownCategories(draft, [1, 2]);

      // Then
      expect(result).toEqual(
        createDraft(
          [
            { ...createPlannedTodo({ actionId: 'a1', categoryId: null }), isSelected: false },
            { ...createPlannedTodo({ actionId: 'a2', categoryId: 2 }), isSelected: true },
            { ...createPlannedMemo(), isSelected: true },
          ],
          1,
        ),
      );
    });
  });

  describe('getPlannedActions', () => {
    it('끝 날짜가 시작 날짜보다 앞선 카드는 계획으로 되돌리지 않고 던진다', () => {
      // Given
      const actions: SelectablePlannedAction[] = [
        {
          ...createPlannedTodo({
            startDate: createDateKey('2026-11-05'),
            endDate: createDateKey('2026-11-04'),
          }),
          isSelected: true,
        },
      ];

      // When
      const toPlannedActions = () => PlanReviewDraftPolicy.getPlannedActions(actions);

      // Then
      expect(toPlannedActions).toThrow(ZodError);
    });
  });

  describe('getSelection', () => {
    it('카드마다 고른 여부를 행동 id로 돌려준다', () => {
      // Given
      const actions: SelectablePlannedAction[] = [
        { ...createPlannedTodo({ actionId: 'a1' }), isSelected: false },
        { ...createPlannedMemo(), isSelected: true },
      ];

      // When
      const selection = PlanReviewDraftPolicy.getSelection(actions);

      // Then
      expect(selection).toEqual({ a1: false, m1: true });
    });
  });
});
