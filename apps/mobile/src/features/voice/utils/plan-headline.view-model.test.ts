import { createPlannedMemo, createPlannedTodo } from '../__tests__/voice.fixtures';
import type { SelectablePlannedAction } from '../domains/plan-review-draft.model';
import { getPlanHeadline, type PlanHeadline } from './plan-headline.view-model';

describe('getPlanHeadline', () => {
  it.each<{ name: string; actions: SelectablePlannedAction[]; expected: PlanHeadline }>([
    {
      name: '고른 할 일이 있으면 그 수를 말한다',
      actions: [
        { ...createPlannedTodo({ actionId: 'a1' }), isSelected: true },
        { ...createPlannedTodo({ actionId: 'a2' }), isSelected: false },
      ],
      expected: { kind: 'todos', count: 1 },
    },
    {
      name: '메모만 고르면 메모로 정리한 것이다',
      actions: [
        { ...createPlannedTodo({ actionId: 'a1', duplicateOfTodoId: 9 }), isSelected: false },
        { ...createPlannedMemo(), isSelected: true },
      ],
      expected: { kind: 'memo' },
    },
    {
      name: '할 일이 전부 겹쳐 꺼져 있으면 이미 있는 것이다',
      actions: [
        { ...createPlannedTodo({ actionId: 'a1', duplicateOfTodoId: 9 }), isSelected: false },
      ],
      expected: { kind: 'already-added' },
    },
    {
      name: '사용자가 모두 끄면 나눈 수를 그대로 둔다',
      actions: [
        { ...createPlannedTodo({ actionId: 'a1' }), isSelected: false },
        { ...createPlannedTodo({ actionId: 'a2', duplicateOfTodoId: 9 }), isSelected: false },
      ],
      expected: { kind: 'todos', count: 2 },
    },
    {
      name: '메모뿐인 계획은 메모를 꺼도 메모로 말한다',
      actions: [{ ...createPlannedMemo(), isSelected: false }],
      expected: { kind: 'memo' },
    },
  ])('$name', ({ actions, expected }) => {
    // When
    const headline = getPlanHeadline(actions);

    // Then
    expect(headline).toEqual(expected);
  });
});
