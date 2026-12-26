import { getSuggestedCategoryIcon } from './category-icon.model';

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
