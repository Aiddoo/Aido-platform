import { isFriendLimitReached } from './friend.model';

describe('isFriendLimitReached', () => {
  it.each([
    { name: '한 자리가 남았으면 false를 반환한다', friendCount: 4, limit: 5, expected: false },
    { name: '한도만큼 찼으면 true를 반환한다', friendCount: 5, limit: 5, expected: true },
    {
      name: '프리미엄이 끝나 한도를 넘겼어도 true를 반환한다',
      friendCount: 6,
      limit: 5,
      expected: true,
    },
    { name: '한도가 없으면 false를 반환한다', friendCount: 100, limit: null, expected: false },
    {
      name: '한도가 0이면 친구가 없어도 true를 반환한다',
      friendCount: 0,
      limit: 0,
      expected: true,
    },
  ])('$name', ({ friendCount, limit, expected }) => {
    // When
    const result = isFriendLimitReached({ friendCount, limit });

    // Then
    expect(result).toBe(expected);
  });
});
