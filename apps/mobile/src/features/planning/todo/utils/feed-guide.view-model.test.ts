import { getTopFeedGuide } from './feed-guide.view-model';

describe('getTopFeedGuide', () => {
  it.each([
    {
      name: '둘 다 있으면 어제 남은 할 일이 먼저다',
      hasCarryOverTodos: true,
      isActivationVisible: true,
      expected: 'carryOver',
    },
    {
      name: '어제 남은 할 일만 있으면 그 카드다',
      hasCarryOverTodos: true,
      isActivationVisible: false,
      expected: 'carryOver',
    },
    {
      name: '처음 쓰는 사람에게는 시작 체크리스트다',
      hasCarryOverTodos: false,
      isActivationVisible: true,
      expected: 'activation',
    },
    {
      name: '권할 것이 없으면 자리를 비운다',
      hasCarryOverTodos: false,
      isActivationVisible: false,
      expected: null,
    },
  ])('$name', ({ hasCarryOverTodos, isActivationVisible, expected }) => {
    // When
    const guide = getTopFeedGuide({ hasCarryOverTodos, isActivationVisible });

    // Then
    expect(guide).toBe(expected);
  });
});
