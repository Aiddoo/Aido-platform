import { TODO_SEARCH_LIMITS } from '@aido/api/vocabulary';

import { findTodoSearchTerm } from './todo-search.model';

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
