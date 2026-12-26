import { range, sum } from 'es-toolkit';

import {
  createCategoryCompletion,
  createDailyCompletion,
} from '../__tests__/daily-completion.fixtures';
import { createParentTodo, createSubTodo } from '../__tests__/sub-todo.fixtures';
import {
  getFoldedTodoIds,
  getInitialRowCounts,
  getLoadingRowCount,
  getVisibleTodos,
  hasTodosToSettle,
  isTodoExpanded,
  splitFinishedTodos,
} from './todo-group.view-model';

function createTodos(count: number) {
  return range(count).map((index) => createParentTodo({ id: index + 1 }));
}

/** 앞의 `completedCount`개를 끝낸 목록 */
function createTodosWithCompleted(count: number, completedCount: number) {
  return createTodos(count).map((todo, index) => ({
    ...todo,
    completed: index < completedCount,
  }));
}

describe('getVisibleTodos', () => {
  it.each([
    { name: '25개는 접지 않는다', count: 25, rowLimit: 20, revealedRowCount: 0, expected: 25 },
    { name: '26개부터 20줄로 접는다', count: 26, rowLimit: 20, revealedRowCount: 0, expected: 20 },
    {
      name: '접힌 24번째 할 일을 밝히면 거기까지 편다',
      count: 26,
      rowLimit: 20,
      revealedRowCount: 24,
      expected: 24,
    },
    {
      name: '보이는 할 일을 밝히면 그대로다',
      count: 26,
      rowLimit: 20,
      revealedRowCount: 3,
      expected: 20,
    },
    {
      name: '한 번 더 보면 20줄이 더 나온다',
      count: 1_204,
      rowLimit: 40,
      revealedRowCount: 0,
      expected: 40,
    },
    { name: '할 일이 없으면 비어 있다', count: 0, rowLimit: 20, revealedRowCount: 0, expected: 0 },
  ])('$name', ({ count, rowLimit, revealedRowCount, expected }) => {
    // When
    const visibleTodos = getVisibleTodos(createTodos(count), { rowLimit, revealedRowCount });

    // Then
    expect(visibleTodos).toHaveLength(expected);
  });
});

describe('getInitialRowCounts', () => {
  it.each([
    { name: '위에서부터 32줄을 채운다', rowCounts: [10, 10, 20], expected: [10, 10, 12] },
    {
      name: '화면 아래 카테고리의 줄은 첫 화면이 보인 뒤에 그린다',
      rowCounts: [20, 20, 20],
      expected: [20, 12, 0],
    },
    {
      name: '한 카테고리가 아주 많아도 접힐 줄은 세지 않아 다음 카테고리를 함께 그린다',
      rowCounts: [1_204, 10],
      expected: [25, 7],
    },
  ])('$name', ({ rowCounts, expected }) => {
    // When
    const initialRowCounts = getInitialRowCounts(rowCounts);

    // Then
    expect(initialRowCounts).toEqual(expected);
  });

  it('카테고리 60개에 1,200개가 있어도 처음에는 40줄을 넘지 않는다', () => {
    // Given
    const rowCounts = range(60).map(() => 20);

    // When
    const initialRowCounts = getInitialRowCounts(rowCounts);

    // Then
    expect(sum(initialRowCounts)).toBeLessThanOrEqual(40);
  });
});

describe('splitFinishedTodos', () => {
  it('내려간 줄만 아래로 나누고 순서는 그대로 둔다', () => {
    // Given
    const todos = createTodosWithCompleted(4, 2);

    // When
    const { activeTodos, finishedTodos } = splitFinishedTodos(todos, new Set([1]));

    // Then
    expect(activeTodos.map((todo) => todo.id)).toEqual([2, 3, 4]);
    expect(finishedTodos.map((todo) => todo.id)).toEqual([1]);
  });
});

describe('hasTodosToSettle', () => {
  it.each([
    { name: '방금 끝낸 줄이 있으면 내려간다', completed: 1, finishedIds: [], expected: true },
    { name: '이미 내려간 줄뿐이면 그대로다', completed: 1, finishedIds: [1], expected: false },
    {
      name: '체크를 푼 줄이 아래에 있으면 올라온다',
      completed: 0,
      finishedIds: [1],
      expected: true,
    },
    { name: '모두 끝냈으면 옮기지 않는다', completed: 3, finishedIds: [1], expected: false },
    { name: '끝낸 것이 없으면 그대로다', completed: 0, finishedIds: [], expected: false },
  ])('$name', ({ completed, finishedIds, expected }) => {
    // Given
    const todos = createTodosWithCompleted(3, completed);

    // When
    const result = hasTodosToSettle(todos, new Set(finishedIds));

    // Then
    expect(result).toBe(expected);
  });
});

describe('getFoldedTodoIds', () => {
  it.each([
    { name: '끝낸 줄 2개는 접지 않는다', completed: 2, expected: [] },
    { name: '끝낸 줄 3개부터 접는다', completed: 3, expected: [1, 2, 3] },
    { name: '모두 끝낸 카테고리도 접는다', completed: 5, expected: [1, 2, 3, 4, 5] },
  ])('$name', ({ completed, expected }) => {
    // When
    const foldedTodoIds = getFoldedTodoIds(createTodosWithCompleted(5, completed));

    // Then
    expect([...foldedTodoIds]).toEqual(expected);
  });
});

describe('getLoadingRowCount', () => {
  it.each([
    { name: '남은 줄을 그 수만큼 잡는다', total: 5, completed: 0, expected: 5 },
    { name: '끝낸 줄이 둘이면 접지 않아 모두 잡는다', total: 5, completed: 2, expected: 5 },
    { name: '끝낸 줄이 셋이면 접힌 한 줄로 잡는다', total: 5, completed: 3, expected: 3 },
    { name: '남은 줄 25개는 모두 보인다', total: 25, completed: 0, expected: 25 },
    { name: '남은 줄 26개는 20줄과 더 보기 한 줄이다', total: 26, completed: 0, expected: 21 },
  ])('$name', ({ total, completed, expected }) => {
    // Given
    const completion = createDailyCompletion({
      date: '2026-03-08',
      categoryBreakdown: [
        createCategoryCompletion({ categoryId: 7, totalTodos: total, completedTodos: completed }),
      ],
    });

    // When
    const rowCount = getLoadingRowCount(7, completion);

    // Then
    expect(rowCount).toBe(expected);
  });

  it.each([
    { name: '그날 기록을 모르면', completion: null },
    {
      name: '할 일이 없는 카테고리면',
      completion: createDailyCompletion({ date: '2026-03-08' }),
    },
  ])('$name 줄을 잡지 않는다', ({ completion }) => {
    // When
    const rowCount = getLoadingRowCount(7, completion);

    // Then
    expect(rowCount).toBe(0);
  });
});

describe('isTodoExpanded', () => {
  it.each<{
    name: string;
    subTodoCount: number;
    expandedById: Parameters<typeof isTodoExpanded>[1];
    expected: boolean;
  }>([
    {
      name: '하위 할 일이 있으면 처음부터 펼친다',
      subTodoCount: 1,
      expandedById: {},
      expected: true,
    },
    { name: '하위 할 일이 없으면 접어 둔다', subTodoCount: 0, expandedById: {}, expected: false },
    {
      name: '사람이 접었으면 접는다',
      subTodoCount: 1,
      expandedById: { 1: false },
      expected: false,
    },
    { name: '사람이 폈으면 편다', subTodoCount: 0, expandedById: { 1: true }, expected: true },
  ])('$name', ({ subTodoCount, expandedById, expected }) => {
    // Given
    const todo = createParentTodo({
      id: 1,
      subTodos: range(subTodoCount).map((index) => createSubTodo({ id: index + 1 })),
    });

    // When
    const isExpanded = isTodoExpanded(todo, expandedById);

    // Then
    expect(isExpanded).toBe(expected);
  });
});
