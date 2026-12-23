import { storedPlanReviewDraftSchema } from './plan-review-form.schema';

describe('storedPlanReviewDraftSchema', () => {
  const action = {
    type: 'create-todo',
    actionId: 'a1',
    title: '보고서 쓰기',
    endDate: null,
    scheduledTime: null,
    repeat: null,
    visibility: null,
    items: [],
    categoryId: 1,
    duplicateOfTodoId: null,
    isSelected: true,
  };

  it('날짜를 읽지 못한 카드만 빼고 못 살린 수를 더한다', () => {
    // Given
    const stored = {
      omittedTodoCount: 1,
      form: {
        actions: [
          { ...action, startDate: '2026-11-10' },
          { ...action, actionId: 'a2', startDate: 'not-a-date' },
        ],
      },
    };

    // When
    const draft = storedPlanReviewDraftSchema.parse(stored);

    // Then
    expect(draft.omittedTodoCount).toBe(2);
    expect(draft.form.actions).toHaveLength(1);
  });
});
