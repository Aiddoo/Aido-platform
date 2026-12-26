import { createBlockedUserDto, createBlockedUsersDto } from '../__tests__/moderation.fixtures';
import { toBlockedUsersPage } from './user-block.mapper';

/** 이름 없이 고른 프로필 그림만 있는 사용자 한 명 */
function createNamelessBlockedUsersDto() {
  return createBlockedUsersDto({
    items: [
      createBlockedUserDto({
        name: null,
        profileImage: 'russian_blue',
        blockedAt: '2026-11-02T10:30:00.000Z',
      }),
    ],
  });
}

describe('toBlockedUsersPage', () => {
  it('차단한 사용자를 앱 모델로 옮기고 차단 시각은 순간으로 읽는다', () => {
    // Given
    const dto = createNamelessBlockedUsersDto();

    // When
    const page = toBlockedUsersPage(dto);

    // Then
    expect(page).toEqual({
      items: [
        {
          id: 'clz7x5p8k0005qz0z8z8z8z8z',
          userTag: 'JOHN2026',
          name: null,
          profileImage: 'russian_blue',
          blockedAt: '2026-11-02T10:30:00.000Z',
        },
      ],
      totalCount: 1,
      nextCursor: null,
    });
  });
});
