import {
  acceptFriendRequestResponseSchema,
  friendListItemSchema,
  friendsListResponseSchema,
  receivedRequestsResponseSchema,
  searchUsersResponseSchema,
  sendFriendRequestResponseSchema,
  sentRequestsResponseSchema,
} from '@aido/api/contracts/follow/v1';
import type { ErrorCodeType } from '@aido/api/errors';
import { createApiError } from '@src/testing/api-error';
import { defineFixture } from '@src/testing/fixture';
import type { z } from 'zod';

import { friendUserSchema } from '../domains/friend.model';
import { searchedUserSchema } from '../domains/searched-user.model';

export const createSendFriendRequestDto = defineFixture(sendFriendRequestResponseSchema, {
  message: '친구 요청을 보냈어요.',
  follow: {
    id: 'clz7x5p8k0010qz0z8z8z8z8z',
    followerId: 'clz7x5p8k0001qz0z8z8z8z8z',
    followingId: 'clz7x5p8k0005qz0z8z8z8z8z',
    status: 'PENDING',
    createdAt: '2026-01-17T15:00:00.000Z',
    updatedAt: '2026-01-17T15:00:00.000Z',
  },
  autoAccepted: false,
});

const FRIEND_DTO: z.input<typeof friendListItemSchema> = {
  id: 'clz7x5p8k0005qz0z8z8z8z8z',
  userTag: 'ABCD1234',
  name: '홍길동',
  profileImage: 'https://example.com/avatar1.jpg',
  followId: 'clz7x5p8k0010qz0z8z8z8z8z',
  friendsSince: '2026-01-15T00:00:00.000Z',
  remindNudgeAvailability: { state: 'AVAILABLE', availableAt: null },
};

export const createFriendDto = defineFixture(friendListItemSchema, FRIEND_DTO);

export const createFriendsListDto = defineFixture(friendsListResponseSchema, {
  friends: [
    FRIEND_DTO,
    {
      id: 'clz7x5p8k0007qz0z8z8z8z8z',
      userTag: 'EFGH5678',
      name: null,
      profileImage: null,
      followId: 'clz7x5p8k0011qz0z8z8z8z8z',
      friendsSince: '2026-02-20T00:00:00.000Z',
      remindNudgeAvailability: { state: 'AVAILABLE', availableAt: null },
    },
  ],
  totalCount: 2,
  hasMore: false,
});

export const createReceivedRequestsDto = defineFixture(receivedRequestsResponseSchema, {
  requests: [
    {
      id: 'clz7x5p8k0008qz0z8z8z8z8z',
      userTag: 'IJKL9012',
      name: '김철수',
      profileImage: 'https://example.com/avatar3.jpg',
      requestedAt: '2026-03-01T10:00:00.000Z',
    },
  ],
  totalCount: 1,
  hasMore: false,
});

export const createSentRequestsDto = defineFixture(sentRequestsResponseSchema, {
  requests: [
    {
      id: 'clz7x5p8k0009qz0z8z8z8z8z',
      userTag: 'MNOP3456',
      name: '이영희',
      profileImage: null,
      requestedAt: '2026-03-02T14:00:00.000Z',
    },
  ],
  totalCount: 1,
  hasMore: false,
});

export const createAcceptFriendRequestDto = defineFixture(acceptFriendRequestResponseSchema, {
  message: '친구 요청을 수락했습니다.',
  friend: {
    id: 'clz7x5p8k0008qz0z8z8z8z8z',
    userTag: 'IJKL9012',
    name: '김철수',
    profileImage: null,
    followId: 'clz7x5p8k0012qz0z8z8z8z8z',
    friendsSince: '2026-03-03T00:00:00.000Z',
  },
});

export const createSearchUsersDto = defineFixture(searchUsersResponseSchema, {
  items: [
    // 추가 가능 (관계 없음)
    {
      id: 'clz7x5p8k0005qz0z8z8z8z8z',
      userTag: 'ABCD1234',
      name: '홍길동',
      profileImage: 'https://example.com/avatar1.jpg',
      isFollowing: false,
      isFollower: false,
      isFriend: false,
      requestPending: false,
    },
    // 요청 대기 중
    {
      id: 'clz7x5p8k0006qz0z8z8z8z8z',
      userTag: 'EFGH5678',
      name: '요청중이',
      profileImage: null,
      isFollowing: false,
      isFollower: false,
      isFriend: false,
      requestPending: true,
    },
    // 이미 친구
    {
      id: 'clz7x5p8k0007qz0z8z8z8z8z',
      userTag: 'IJKL9012',
      name: '내친구',
      profileImage: null,
      isFollowing: true,
      isFollower: true,
      isFriend: true,
      requestPending: false,
    },
    // 동명이인 (첫 번째 홍길동과 이름 동일, 태그 다름)
    {
      id: 'clz7x5p8k0008qz0z8z8z8z8z',
      userTag: 'MNOP3456',
      name: '홍길동',
      profileImage: null,
      isFollowing: false,
      isFollower: false,
      isFriend: false,
      requestPending: false,
    },
  ],
  totalCount: 4,
  hasMore: false,
  nextCursor: null,
});

export function createFriendApiError(
  overrides?: Partial<{ code: ErrorCodeType; message: string; status: number }>,
) {
  return createApiError(overrides?.code ?? 'FOLLOW_0901', {
    message: overrides?.message ?? '자기 자신에게 친구 요청을 보낼 수 없어요',
    status: overrides?.status ?? 400,
  });
}

const friendUser = defineFixture(friendUserSchema, {
  id: 'friend-1',
  followId: 'follow-friend-1',
  userTag: 'ABCD1234',
  name: '친구',
  profileImage: null,
  friendsSince: '2026-10-03T00:00:00.000Z',
  remindNudgeAvailability: { state: 'AVAILABLE', availableAt: null },
});

export function createFriendUser(id: string) {
  return friendUser({ id, followId: `follow-${id}` });
}

export const createSearchedUser = defineFixture(searchedUserSchema, {
  id: 'clz7x5p8k0005qz0z8z8z8z8z',
  userTag: 'ABCD1234',
  name: '홍길동',
  profileImage: null,
  isFriend: false,
  isRequestPending: false,
});
