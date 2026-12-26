import { createTodoCategory } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { createParentTodo } from '@src/features/planning/todo/__tests__/sub-todo.fixtures';

import { findMatchingCategoryId } from './planned-category.model';

const FIRST = createTodoCategory({ id: 1, name: '중요한 일' });
const WORK = createTodoCategory({ id: 2, name: '업무' });
const LIVING = createTodoCategory({ id: 3, name: '🏠 생활' });
const EXERCISE = createTodoCategory({ id: 4, name: 'Work out' });
const ENGLISH_WORK = createTodoCategory({ id: 5, name: 'Work' });
const ONE_LETTER = createTodoCategory({ id: 6, name: '일' });
const EMOJI_ONLY = createTodoCategory({ id: 7, name: '🏋️' });
const CATEGORIES = [FIRST, WORK, LIVING, EXERCISE, ENGLISH_WORK, ONE_LETTER, EMOJI_ONLY];

describe('findMatchingCategoryId', () => {
  it.each([
    { scenario: '이름이 그대로 들어 있으면', title: '업무 메일 보내기', expected: WORK.id },
    { scenario: '한글 이름 뒤에 말이 붙어도', title: '업무에 회의록 넣기', expected: WORK.id },
    { scenario: '이름에 이모지가 있어도', title: '생활 장보기', expected: LIVING.id },
    { scenario: '대소문자가 달라도', title: 'send WORK email', expected: ENGLISH_WORK.id },
    { scenario: '두 이름에 걸리면 긴 쪽으로', title: 'work out at 7', expected: EXERCISE.id },
  ])('$scenario 그 카테고리를 고른다', ({ title, expected }) => {
    // When
    const result = findMatchingCategoryId(title, { categories: CATEGORIES, todos: [] });

    // Then
    expect(result).toBe(expected);
  });

  it.each([
    { scenario: '이름을 말하지 않았으면', title: '밥 먹기' },
    { scenario: '영어 이름이 다른 낱말의 일부면', title: 'homework' },
    { scenario: '한글 이름이 낱말 가운데 있으면', title: '잔업무 정리' },
    { scenario: '한 글자 이름이 다른 낱말의 앞이면', title: '일기 쓰기' },
  ])('$scenario 첫 카테고리를 대신 고르지 않는다', ({ title }) => {
    // When
    const result = findMatchingCategoryId(title, { categories: CATEGORIES, todos: [] });

    // Then
    expect(result).toBeNull();
  });

  it('이름이 없으면 전에 같은 제목을 넣어 둔 카테고리를 고른다', () => {
    // Given
    const todos = [
      createParentTodo({ title: '밥 먹기 전 손 씻기', category: WORK }),
      createParentTodo({ title: '밥 먹기!', category: LIVING }),
    ];

    // When
    const result = findMatchingCategoryId('밥 먹기', { categories: CATEGORIES, todos });

    // Then
    expect(result).toBe(LIVING.id);
  });

  it('이름을 말했으면 같은 제목의 할 일보다 먼저다', () => {
    // Given
    const todos = [createParentTodo({ title: '업무 정리', category: LIVING })];

    // When
    const result = findMatchingCategoryId('업무 정리', { categories: CATEGORIES, todos });

    // Then
    expect(result).toBe(WORK.id);
  });

  it('지워졌거나 아직 저장되지 않은 카테고리는 고르지 않는다', () => {
    // Given
    const optimistic = createTodoCategory({ id: -1, name: '운동' });
    const todos = [createParentTodo({ title: '운동 가기', category: WORK })];

    // When
    const result = findMatchingCategoryId('운동 가기', { categories: [FIRST, optimistic], todos });

    // Then
    expect(result).toBeNull();
  });
});
