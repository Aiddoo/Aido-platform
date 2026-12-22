import { splitTitleBySearchTerm } from './todo-search-highlight.view-model';

describe('splitTitleBySearchTerm', () => {
  it.each([
    ['Gym 가기, gym', 'gym', ['[Gym]', ' 가기, ', '[gym]']],
    ['할인 50% (오늘)', '50% (', ['할인 ', '[50% (]', '오늘)']],
    ['장보기', '운동', ['장보기']],
  ])('%j에서 %j와 같은 글만 가려낸다', (title, term, expected) => {
    // When
    const parts = splitTitleBySearchTerm(title, term);

    // Then
    expect(parts.map(({ text, isMatch }) => (isMatch ? `[${text}]` : text))).toEqual(expected);
  });
});
