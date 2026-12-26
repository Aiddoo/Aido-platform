import { createFriendsListDto, createSearchUsersDto } from '../__tests__/friend.fixtures';
import { toFriendsPage, toSearchedUsersPage } from './friend.mapper';

describe('toFriendsPage', () => {
  it('다음 쪽이 있으면 마지막 친구의 followId가 다음 커서다', () => {
    // Given
    const dto = createFriendsListDto({ hasMore: true });

    // When
    const page = toFriendsPage(dto);

    // Then
    expect(page.nextCursor).toBe(dto.friends.at(-1)?.followId);
  });

  it.each([
    { name: '마지막 쪽', overrides: { hasMore: false } },
    { name: '다음 쪽이 있다는데 빈 쪽', overrides: { hasMore: true, friends: [] } },
  ])('$name이면 다음 커서가 없다', ({ overrides }) => {
    // Given
    const dto = createFriendsListDto(overrides);

    // When
    const page = toFriendsPage(dto);

    // Then
    expect(page.nextCursor).toBeNull();
  });
});

describe('toSearchedUsersPage', () => {
  it('관계 flag를 보존하고 nextCursor를 전달한다', () => {
    // Given
    const dto = createSearchUsersDto();

    // When
    const page = toSearchedUsersPage(dto);

    // Then
    expect(page.items.map((user) => user.isFriend)).toEqual(dto.items.map((user) => user.isFriend));
    expect(page.nextCursor).toBe(dto.nextCursor);
  });
});
