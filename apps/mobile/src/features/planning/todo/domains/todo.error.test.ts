import { ErrorCode } from '@aido/api/errors';

import { createTodoApiError } from '../__tests__/todo.fixtures';
import {
  findTodoBatchRejection,
  isCategoryTodoLimitError,
  isRecurringCategoryTodoLimitError,
  isTodoUnavailableError,
} from './todo.error';

describe('isTodoUnavailableError', () => {
  it.each([
    {
      name: '지웠거나 볼 수 없는 할 일(TODO_0801)',
      error: createTodoApiError({ code: ErrorCode.TODO_0801 }),
      expected: true,
    },
    {
      name: '다른 404(TODO_0810)',
      error: createTodoApiError({ code: ErrorCode.TODO_0810 }),
      expected: false,
    },
    { name: 'API 오류가 아닌 것', error: new Error('x'), expected: false },
  ])('$name이면 $expected다', ({ error, expected }) => {
    // When
    const unavailable = isTodoUnavailableError(error);

    // Then
    expect(unavailable).toBe(expected);
  });
});

describe('isCategoryTodoLimitError', () => {
  it('카테고리 한도 코드만 참이고 반복 한도 코드는 아니다', () => {
    // Given
    const category = createTodoApiError({ code: ErrorCode.TODO_0811 });
    const recurring = createTodoApiError({ code: ErrorCode.TODO_0813 });

    // When
    const categoryResult = isCategoryTodoLimitError(category);
    const recurringResult = isCategoryTodoLimitError(recurring);

    // Then
    expect(categoryResult).toBe(true);
    expect(recurringResult).toBe(false);
  });
});

describe('isRecurringCategoryTodoLimitError', () => {
  it('반복 할 일의 카테고리 한도 코드는 참이다', () => {
    // Given
    const recurring = createTodoApiError({ code: ErrorCode.TODO_0813 });

    // When
    const result = isRecurringCategoryTodoLimitError(recurring);

    // Then
    expect(result).toBe(true);
  });
});

describe('findTodoBatchRejection', () => {
  it.each([
    { name: '카테고리 한도', code: ErrorCode.TODO_0811, isCategoryFull: true },
    { name: '반복 할 일의 카테고리 한도', code: ErrorCode.TODO_0813, isCategoryFull: true },
    { name: '없는 카테고리', code: ErrorCode.TODO_CATEGORY_0851, isCategoryFull: false },
  ])('막힌 줄이 몇 번째인지와 까닭을 알려 준다($name)', ({ code, isCategoryFull }) => {
    // Given
    const error = createTodoApiError({ code: ErrorCode.TODO_0848, details: { index: 2, code } });

    // When
    const rejection = findTodoBatchRejection(error);

    // Then
    // 서버의 위치는 0부터라 2는 세 번째다
    expect(rejection).toEqual({ position: 3, isCategoryFull });
  });

  it.each([
    { name: '줄을 모르는 거절', error: createTodoApiError({ code: ErrorCode.TODO_0848 }) },
    { name: '다른 오류', error: createTodoApiError({ code: ErrorCode.TODO_0811 }) },
    { name: 'API 오류가 아닌 것', error: new Error('x') },
  ])('$name은 null이다', ({ error }) => {
    // When
    const rejection = findTodoBatchRejection(error);

    // Then
    expect(rejection).toBeNull();
  });
});
