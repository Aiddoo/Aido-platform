import { TODO_SEARCH_LIMITS } from '@aido/api/vocabulary';

import { createParentTodo } from '../__tests__/sub-todo.fixtures';
import {
  findTodoSearchTerm,
  isTodoSearchTextFull,
  limitTodoSearchText,
  type TodoSearchPage,
  TodoSearchPagePolicy,
} from './todo-search.model';

const LIMIT = TODO_SEARCH_LIMITS.TERM_MAX_LENGTH;

describe('findTodoSearchTerm', () => {
  it.each([
    ['', null],
    ['   ', null],
    [' 장보기 ', '장보기'],
    ['가', '가'],
    ['가'.repeat(LIMIT), '가'.repeat(LIMIT)],
    ['가'.repeat(LIMIT + 1), '가'.repeat(LIMIT)],
    [`${'가'.repeat(LIMIT - 1)}😀`, '가'.repeat(LIMIT - 1)],
    [`${'가'.repeat(LIMIT - 1)} 나`, '가'.repeat(LIMIT - 1)],
  ])('%j은 서버가 받는 검색어 %j가 된다', (text, expected) => {
    // When
    const term = findTodoSearchTerm(text);

    // Then
    expect(term).toBe(expected);
  });
});

describe('검색 칸의 한도', () => {
  it.each([
    [LIMIT - 1, LIMIT - 1, false],
    [LIMIT, LIMIT, true],
    [LIMIT + 1, LIMIT, true],
  ])('%i자를 적으면 %i자가 남고 꽉 찼는지는 %s다', (length, expectedLength, expectedFull) => {
    // When
    const text = limitTodoSearchText('가'.repeat(length));

    // Then
    expect(text).toHaveLength(expectedLength);
    expect(isTodoSearchTextFull(text)).toBe(expectedFull);
  });
});

describe('TodoSearchPagePolicy.findNextCursor', () => {
  function createPage(ids: readonly number[], nextCursor: number | null): TodoSearchPage {
    return { items: ids.map((id) => createParentTodo({ id })), nextCursor };
  }

  it('마지막 쪽이면 이어 받지 않는다', () => {
    // When
    const cursor = TodoSearchPagePolicy.findNextCursor([
      createPage([9, 8], 8),
      createPage([7], null),
    ]);

    // Then
    expect(cursor).toBeNull();
  });

  it('쪽의 마지막 할 일을 지웠으면 남은 마지막 할 일부터 잇는다', () => {
    // Given
    // 서버가 준 커서 7은 지운 할 일이다
    const pages = [createPage([9], 7)];

    // When
    const cursor = TodoSearchPagePolicy.findNextCursor(pages);

    // Then
    expect(cursor).toBe(9);
  });

  it('마지막 쪽을 모두 지웠으면 앞 쪽의 마지막 할 일부터 잇는다', () => {
    // When
    const cursor = TodoSearchPagePolicy.findNextCursor([createPage([9, 8], 8), createPage([], 5)]);

    // Then
    expect(cursor).toBe(8);
  });

  it('남은 할 일이 하나도 없으면 서버가 준 커서를 그대로 쓴다', () => {
    // When
    const cursor = TodoSearchPagePolicy.findNextCursor([createPage([], 5)]);

    // Then
    expect(cursor).toBe(5);
  });
});
