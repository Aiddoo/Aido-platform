import { createDateKey } from '@src/testing/date-key';
import { ZodError } from 'zod';

import { createPlannedMemo, createPlannedTodo, createTodoPlan } from '../__tests__/voice.fixtures';
import {
  createDraftVoicePlan,
  createPlanReviewDraft,
  type PlanReviewDraft,
  PlanReviewDraftPolicy,
  planReviewDraftSchema,
  type SavedPlanReviewDraft,
  type SelectablePlannedTodo,
} from './plan-review-draft.model';
import { type VoicePlan, voicePlanIdSchema } from './voice-plan.model';

function createDraft(actions: SelectablePlannedTodo[], omittedTodoCount = 0): PlanReviewDraft {
  return { omittedTodoCount, form: { actions } };
}

function createSavedDraft(actions: SavedPlanReviewDraft['form']['actions']): SavedPlanReviewDraft {
  return { omittedTodoCount: 0, form: { actions } };
}

describe('createPlanReviewDraft', () => {
  it('이미 있는 할 일만 꺼 두고 새 할 일은 골라 둔 채 시작한다', () => {
    // Given
    const plan = {
      ...createTodoPlan(
        createPlannedTodo({ actionId: 'a1', duplicateOfTodoId: 9 }),
        createPlannedTodo({ actionId: 'a2' }),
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
    ]);
  });
});

describe('createDraftVoicePlan', () => {
  it('초안에서 고친 카드로 계획을 다시 만들고 고름 표시는 계획에 남기지 않는다', () => {
    // Given
    const draft = createDraft(
      [{ ...createPlannedTodo({ actionId: 'a1', title: '영양제 두 알 먹기' }), isSelected: false }],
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
      actions: [createPlannedTodo({ actionId: 'a1', title: '영양제 두 알 먹기' })],
      omittedTodoCount: 1,
    });
  });

  it('서버 계획으로 만든 초안을 그대로 되돌리면 처음 계획과 같다', () => {
    // Given
    const original = createTodoPlan(createPlannedTodo({ actionId: 'a1', duplicateOfTodoId: 9 }));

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
      const draft = createSavedDraft([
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
      {
        name: '메모 카드뿐이면 할 일 하나로 센다',
        draft: createSavedDraft([{ ...createPlannedMemo(), isSelected: true }]),
        expected: 1,
      },
      { name: '카드가 없으면 0이다', draft: createSavedDraft([]), expected: 0 },
    ])('$name', ({ draft, expected }) => {
      // When
      const count = PlanReviewDraftPolicy.getTodoCount(draft);

      // Then
      expect(count).toBe(expected);
    });
  });

  describe('withoutMemos', () => {
    const today = createDateKey('2026-11-05');

    it('할 일이 있으면 메모 카드만 빼고 담지 못한 할 일로 세지 않는다', () => {
      // Given
      const todo = { ...createPlannedTodo(), isSelected: false };
      const draft = createSavedDraft([todo, { ...createPlannedMemo(), isSelected: true }]);

      // When
      const next = PlanReviewDraftPolicy.withoutMemos(draft, today);

      // Then
      expect(next).toEqual({ omittedTodoCount: draft.omittedTodoCount, form: { actions: [todo] } });
    });

    it('메모 카드뿐이면 말한 날의 할 일 하나로 바꾼다', () => {
      // Given
      const draft = createSavedDraft([{ ...createPlannedMemo(), isSelected: false }]);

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
          ],
          1,
        ),
      );
    });
  });

  describe('getPlannedActions', () => {
    it('선택을 끈 카드까지 고친 순서대로 복원하고 선택 표시는 빼 둔다', () => {
      // Given
      const first = createPlannedTodo({ actionId: 'a2', title: '청소하기' });
      const second = createPlannedTodo({ actionId: 'a1', title: '장보기' });
      const draft = createDraft([
        { ...first, isSelected: false },
        { ...second, isSelected: true },
      ]);

      // When
      const actions = PlanReviewDraftPolicy.getPlannedActions(draft);

      // Then
      expect(actions).toEqual([first, second]);
    });

    it('끝 날짜가 시작 날짜보다 앞선 카드는 계획으로 되돌리지 않고 던진다', () => {
      // Given
      const draft = createDraft([
        {
          ...createPlannedTodo({
            startDate: createDateKey('2026-11-05'),
            endDate: createDateKey('2026-11-04'),
          }),
          isSelected: true,
        },
      ]);

      // When
      const toPlannedActions = () => PlanReviewDraftPolicy.getPlannedActions(draft);

      // Then
      expect(toPlannedActions).toThrow(ZodError);
    });
  });

  describe('getSelectedActions', () => {
    it('고른 카드만 계획으로 바꾸고 다시 고를 초안은 그대로 둔다', () => {
      // Given
      const chosen = createPlannedTodo({ actionId: 'a2', title: '화장실 청소' });
      const draft = createDraft([
        { ...createPlannedTodo({ actionId: 'a1' }), isSelected: false },
        { ...chosen, isSelected: true },
      ]);

      // When
      const actions = PlanReviewDraftPolicy.getSelectedActions(draft);

      // Then
      expect(actions).toEqual([chosen]);
      expect(draft.form.actions.map((todo) => todo.isSelected)).toEqual([false, true]);
    });
  });

  describe('getSelection', () => {
    it('카드마다 고른 여부를 행동 id로 돌려준다', () => {
      // Given
      const draft = createDraft([
        { ...createPlannedTodo({ actionId: 'a1' }), isSelected: false },
        { ...createPlannedTodo({ actionId: 'a2' }), isSelected: true },
      ]);

      // When
      const selection = PlanReviewDraftPolicy.getSelection(draft);

      // Then
      expect(selection).toEqual({ a1: false, a2: true });
    });
  });
});
