import { range } from 'es-toolkit';

import { type TodoSearchHistory, TodoSearchHistoryPolicy } from './todo-search-history.model';

describe('TodoSearchHistoryPolicy', () => {
  it('새 검색어를 맨 앞에 둔다', () => {
    // When
    const history = TodoSearchHistoryPolicy.withTermAdded({ terms: ['운동'] }, '장보기');

    // Then
    expect(history.terms).toEqual(['장보기', '운동']);
  });

  it('대소문자만 다른 검색어는 하나로 보고 방금 찾은 글자로 맨 앞에 옮긴다', () => {
    // When
    const history = TodoSearchHistoryPolicy.withTermAdded({ terms: ['운동', 'Gym'] }, 'gym');

    // Then
    expect(history.terms).toEqual(['gym', '운동']);
  });

  it('열 개를 넘으면 가장 오래된 검색어를 버린다', () => {
    // Given
    const terms = range(10).map((index) => `검색어 ${index}`);
    const full = terms.reduce<TodoSearchHistory>(
      (history, term) => TodoSearchHistoryPolicy.withTermAdded(history, term),
      { terms: [] },
    );

    // When
    const history = TodoSearchHistoryPolicy.withTermAdded(full, '새 검색어');

    // Then
    expect(history.terms).toHaveLength(10);
    expect(history.terms[0]).toBe('새 검색어');
    expect(history.terms).not.toContain('검색어 0');
  });

  it('대소문자만 다른 검색어도 같은 말로 보고 지운다', () => {
    // When
    const history = TodoSearchHistoryPolicy.withTermRemoved({ terms: ['Milk'] }, 'milk');

    // Then
    expect(history.terms).toEqual([]);
  });

  it('고른 검색어만 지운다', () => {
    // When
    const history = TodoSearchHistoryPolicy.withTermRemoved({ terms: ['장보기', '운동'] }, '운동');

    // Then
    expect(history.terms).toEqual(['장보기']);
  });

  it('지운 검색어를 있던 자리에 되돌린다', () => {
    // When
    const history = TodoSearchHistoryPolicy.withTermRestored(
      { terms: ['장보기', '회의'] },
      { term: '운동', index: 1 },
    );

    // Then
    expect(history.terms).toEqual(['장보기', '운동', '회의']);
  });

  it('지운 사이 다시 찾은 검색어는 되돌려도 두 번 남지 않는다', () => {
    // Given
    const history: TodoSearchHistory = { terms: ['gym', '장보기'] };

    // When
    const restored = TodoSearchHistoryPolicy.withTermRestored(history, { term: 'Gym', index: 1 });

    // Then
    expect(restored.terms).toEqual(['gym', '장보기']);
  });

  it('지운 사이 열 개가 찼으면 되돌린 뒤에도 열 개다', () => {
    // Given
    const terms = range(10).map((index) => `검색어 ${index}`);

    // When
    const history = TodoSearchHistoryPolicy.withTermRestored({ terms }, { term: '운동', index: 9 });

    // Then
    expect(history.terms).toHaveLength(10);
    expect(history.terms.at(-1)).toBe('운동');
  });
});
