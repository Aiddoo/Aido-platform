import { createTodoCategory } from '../__tests__/todo-category.fixtures';
import { getCategoryIcon, getSuggestedCategoryIcon } from './category-icon.view-model';

describe('getSuggestedCategoryIcon', () => {
  it.each([
    ['운동', 'paw'],
    ['Morning workout', 'paw'],
    ['회사 업무', 'box'],
    ['Work', 'box'],
    ['장보기', 'can'],
    ['친구 약속', 'bell'],
    ['약 먹기', 'milk'],
    ['집안일', 'comb'],
    ['영어 공부', 'mouse'],
    ['취미', 'yarn'],
    ['여름 여행', 'wand'],
    ['고양이 돌보기', 'cat'],
    ['우리 집', 'bowl'],
    ['할 일', 'bone'],
    ['Education', 'bone'],
    ['', 'bone'],
  ])('이름이 "%s"면 %s를 고른다', (name, expected) => {
    // When
    const icon = getSuggestedCategoryIcon(name);

    // Then
    expect(icon).toBe(expected);
  });
});

describe('getCategoryIcon', () => {
  it.each([
    { title: '고른 그림이 있으면 이름과 달라도 그 그림이다', icon: 'yarn', expected: 'yarn' },
    { title: '고르지 않았으면 이름에 어울리는 그림이다', icon: null, expected: 'paw' },
  ] as const)('$title', ({ icon, expected }) => {
    // Given
    const category = createTodoCategory({ name: '운동', icon });

    // When
    const shownIcon = getCategoryIcon(category);

    // Then
    expect(shownIcon).toBe(expected);
  });
});
