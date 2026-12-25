import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { createTestQueryClient } from '@src/testing/core';
import type { QueryClient } from '@tanstack/react-query';

import { createInvite } from '../__tests__/invite.fixtures';
import {
  invalidateAfterRedeem,
  invalidateOnInviteNotification,
  setMyInviteInCache,
} from './invite-cache';
import { INVITE_QUERY_KEYS } from './invite-query-keys';

const INVITE_DEPENDENT_KEY = ['other-feature', 'depends-on-invite'];
const INDEPENDENT_KEY = ['other-feature', 'independent'];

function createQueryClient() {
  const queryClient = createTestQueryClient();
  queryClient.getQueryCache().build(queryClient, {
    queryKey: INVITE_DEPENDENT_KEY,
    meta: { refreshOnInviteChange: true },
  });
  queryClient.setQueryData(INVITE_DEPENDENT_KEY, []);
  queryClient.setQueryData(INDEPENDENT_KEY, []);
  return queryClient;
}

describe('invite-cache', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createQueryClient();
  });

  describe('setMyInviteInCache', () => {
    it('새 요약을 바로 넣고 이전 코드 미리보기를 지운다', () => {
      // Given
      const myInvite = createInvite({ code: 'B7TZ2N' });
      queryClient.setQueryData(INVITE_QUERY_KEYS.preview({ inviteCode: 'K7M2QX' }), {
        inviter: { name: null, profileImage: null },
      });

      // When
      setMyInviteInCache(queryClient, myInvite);

      // Then
      expect(queryClient.getQueryData(INVITE_QUERY_KEYS.me())).toEqual(myInvite);
      expect(
        queryClient.getQueryData(INVITE_QUERY_KEYS.preview({ inviteCode: 'K7M2QX' })),
      ).toBeUndefined();
    });
  });

  describe('invalidateAfterRedeem', () => {
    it('refreshOnInviteChange로 밝힌 조회와 내 정보를 다시 불러오고 쓴 코드의 미리보기를 지운다', async () => {
      // Given
      queryClient.setQueryData(INVITE_QUERY_KEYS.preview({ inviteCode: 'K7M2QX' }), {
        inviter: { name: null, profileImage: null },
      });
      queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser());

      // When
      await invalidateAfterRedeem(queryClient, { inviteCode: 'K7M2QX' });

      // Then
      expect(queryClient.getQueryState(INVITE_DEPENDENT_KEY)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(INDEPENDENT_KEY)?.isInvalidated).toBe(false);
      expect(queryClient.getQueryState(USER_QUERY_KEYS.me())?.isInvalidated).toBe(true);
      expect(
        queryClient.getQueryData(INVITE_QUERY_KEYS.preview({ inviteCode: 'K7M2QX' })),
      ).toBeUndefined();
    });
  });

  describe('invalidateOnInviteNotification', () => {
    it('초대 요약·초대한 친구 목록, refreshOnInviteChange로 밝힌 조회와 내 정보를 다시 불러오게 한다', async () => {
      // Given
      queryClient.setQueryData(INVITE_QUERY_KEYS.me(), createInvite());
      queryClient.setQueryData(INVITE_QUERY_KEYS.invitees({}), { pages: [], pageParams: [] });
      queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser());

      // When
      await invalidateOnInviteNotification(queryClient);

      // Then
      const keys = [
        INVITE_QUERY_KEYS.me(),
        INVITE_QUERY_KEYS.invitees({}),
        INVITE_DEPENDENT_KEY,
        USER_QUERY_KEYS.me(),
      ];
      expect(keys.map((key) => queryClient.getQueryState(key)?.isInvalidated)).toEqual([
        true,
        true,
        true,
        true,
      ]);
    });
  });
});
