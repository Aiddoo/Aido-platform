import { ErrorCode, type ErrorCodeType } from '@aido/api/errors';

import { createTodoApiError } from '../__tests__/todo.fixtures';
import {
  findRejectedTodoField,
  findTodoBatchRejection,
  isCategoryTodoLimitError,
  isRecurringCategoryTodoLimitError,
  isTodoUnavailableError,
  type RejectedTodoField,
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

describe('findRejectedTodoField', () => {
  it.each([
    { name: '카테고리가 가득 참', code: ErrorCode.TODO_0811, expected: 'categoryId' },
    { name: '고른 카테고리가 지워짐', code: ErrorCode.TODO_CATEGORY_0851, expected: 'categoryId' },
    { name: '회차가 카테고리 한도를 넘음', code: ErrorCode.TODO_0813, expected: 'repeat' },
    { name: '반복 개수 한도', code: ErrorCode.TODO_0842, expected: 'repeat' },
    { name: '생길 날이 없는 반복', code: ErrorCode.TODO_0843, expected: 'repeat' },
    { name: '받을 수 없는 반복 규칙', code: ErrorCode.TODO_0845, expected: 'repeat' },
    { name: '이미 끝난 반복', code: ErrorCode.TODO_0846, expected: null },
    { name: '지워진 할 일', code: ErrorCode.TODO_0801, expected: null },
  ] satisfies { name: string; code: ErrorCodeType; expected: RejectedTodoField | null }[])(
    '$name($code)이면 다시 고를 칸은 $expected다',
    ({ code, expected }) => {
      // Given
      const error = createTodoApiError({ code });

      // When
      const field = findRejectedTodoField(error);

      // Then
      expect(field).toBe(expected);
    },
  );

  it('끊긴 연결은 다시 고를 칸이 없다', () => {
    // When
    const field = findRejectedTodoField(new Error('network'));

    // Then
    expect(field).toBeNull();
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
