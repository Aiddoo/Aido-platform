import { unwrap } from '@src/core/errors/result';
import { createHttpClientStub } from '@src/testing/core';

import { createSearchUsersDto } from '../__tests__/friend.fixtures';
import { FriendApi } from './friend.api';

describe('FriendApi', () => {
  let httpClient: ReturnType<typeof createHttpClientStub>;
  let service: FriendApi;

  beforeEach(() => {
    httpClient = createHttpClientStub();
    service = new FriendApi(httpClient);
  });

  describe('searchUsers', () => {
    it('검색어의 앞뒤 공백을 지우고 조회해 페이지를 반환한다', async () => {
      // Given
      const dto = createSearchUsersDto();
      httpClient.get.mockResolvedValue({ ok: true, value: dto });

      // When
      const result = await service.searchUsers({ query: '  홍길동  ', cursor: 'c1', limit: 20 });

      // Then
      expect(httpClient.get).toHaveBeenCalledWith('v1/follows/search', {
        params: { q: '홍길동', cursor: 'c1', limit: 20 },
      });
      expect(result.ok).toBe(true);
      const page = unwrap(result);
      expect(page.items).toHaveLength(4);
      expect(page.nextCursor).toBeNull();
      // 동명이인 2명이 태그로 구분됨
      const hongs = page.items.filter((u) => u.name === '홍길동');
      expect(hongs).toHaveLength(2);
      expect(new Set(hongs.map((u) => u.userTag)).size).toBe(2);
    });
  });
});
