import { createPlannedTodo } from '../__tests__/voice.fixtures';
import type { SelectablePlannedTodo } from '../domains/plan-review-draft.model';
import { getPlanHeadline, type PlanHeadline } from './plan-headline.view-model';

describe('getPlanHeadline', () => {
  it.each<{ name: string; todos: SelectablePlannedTodo[]; expected: PlanHeadline }>([
    {
      name: '고른 할 일이 있으면 그 수를 말한다',
      todos: [
        { ...createPlannedTodo({ actionId: 'a1' }), isSelected: true },
        { ...createPlannedTodo({ actionId: 'a2' }), isSelected: false },
      ],
      expected: { kind: 'todos', count: 1 },
    },
    {
      name: '할 일이 전부 겹쳐 꺼져 있으면 이미 있는 것이다',
      todos: [
        { ...createPlannedTodo({ actionId: 'a1', duplicateOfTodoId: 9 }), isSelected: false },
      ],
      expected: { kind: 'already-added' },
    },
    {
      name: '사용자가 모두 끄면 나눈 수를 그대로 둔다',
      todos: [
        { ...createPlannedTodo({ actionId: 'a1' }), isSelected: false },
        { ...createPlannedTodo({ actionId: 'a2', duplicateOfTodoId: 9 }), isSelected: false },
      ],
      expected: { kind: 'todos', count: 2 },
    },
  ])('$name', ({ todos, expected }) => {
    // When
    const headline = getPlanHeadline(todos);

    // Then
    expect(headline).toEqual(expected);
  });
});
