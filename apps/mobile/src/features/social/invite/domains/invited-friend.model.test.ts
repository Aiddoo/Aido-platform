import { DAY_MS } from '@src/shared/constants/time-units';
import { fromEpochMs, toEpochMs, toInstant } from '@src/shared/date/instant';
import { orderBy } from 'es-toolkit';

import { createInvitedFriend } from '../__tests__/invite.fixtures';
import {
  InvitedFriendPolicy,
  orderByJoinedAtDesc,
  orderByWaitingFirst,
} from './invited-friend.model';

describe('orderByJoinedAtDesc', () => {
  it('나중에 가입한 친구가 앞에 오도록 정렬 값을 반환한다', () => {
    // Given
    const earlier = createInvitedFriend({
      id: 'earlier',
      joinedAt: toInstant('2026-11-01T00:00:00Z'),
    });
    const later = createInvitedFriend({
      id: 'later',
      joinedAt: toInstant('2026-11-03T00:00:00Z'),
    });

    // When
    const result = orderBy([earlier, later], [orderByJoinedAtDesc], ['asc']);

    // Then
    expect(result.map((friend) => friend.id)).toEqual(['later', 'earlier']);
  });
});

describe('orderByWaitingFirst', () => {
  it('기다리는 친구가 먼저, 같은 상태끼리는 최근 가입 순으로 정렬 값을 반환한다', () => {
    // Given
    const rewardedLater = createInvitedFriend({
      id: 'rewarded-later',
      status: 'REWARDED',
      joinedAt: toInstant('2026-11-05T00:00:00Z'),
    });
    const waitingEarlier = createInvitedFriend({
      id: 'waiting-earlier',
      status: 'JOINED',
      joinedAt: toInstant('2026-11-01T00:00:00Z'),
    });
    const waitingLater = createInvitedFriend({
      id: 'waiting-later',
      status: 'JOINED',
      joinedAt: toInstant('2026-11-03T00:00:00Z'),
    });

    // When
    const result = orderBy(
      [rewardedLater, waitingEarlier, waitingLater],
      [orderByWaitingFirst, orderByJoinedAtDesc],
      ['asc', 'asc'],
    );

    // Then
    // JOINED(0) → 그 외(1), 같은 값이면 -joinedAt 오름차순
    expect(result.map((friend) => friend.id)).toEqual([
      'waiting-later',
      'waiting-earlier',
      'rewarded-later',
    ]);
  });
});

describe('InvitedFriendPolicy', () => {
  describe('findDaysUntilExpiry', () => {
    const EXPIRES_AT = toInstant('2026-11-16T10:30:00.000Z');

    it.each([
      { name: '마감 1ms 전이면 1일을 반환한다', remainingMs: 1, expected: 1 },
      { name: '꼭 하루가 남았으면 1일을 반환한다', remainingMs: DAY_MS, expected: 1 },
      { name: '하루에서 1ms가 더 남았으면 2일을 반환한다', remainingMs: DAY_MS + 1, expected: 2 },
      { name: '마감 순간에는 0일을 반환한다', remainingMs: 0, expected: 0 },
      { name: '마감이 지났으면 0일을 반환한다', remainingMs: -DAY_MS, expected: 0 },
    ])('$name', ({ remainingMs, expected }) => {
      // Given
      const friend = createInvitedFriend({ expiresAt: EXPIRES_AT });
      const now = fromEpochMs(toEpochMs(EXPIRES_AT) - remainingMs);

      // When
      const result = InvitedFriendPolicy.findDaysUntilExpiry(friend, now);

      // Then
      expect(result).toBe(expected);
    });

    it('마감이 없으면 null을 반환한다', () => {
      // Given
      const friend = createInvitedFriend({ status: 'REWARDED', expiresAt: null });

      // When
      const result = InvitedFriendPolicy.findDaysUntilExpiry(friend, EXPIRES_AT);

      // Then
      expect(result).toBeNull();
    });
  });

  describe('getPawPrintState', () => {
    it.each([
      ['JOINED', 'waiting'],
      ['QUALIFIED', 'stamped'],
      ['REWARDED', 'stamped'],
      ['REJECTED', 'excluded'],
      ['UNKNOWN', 'unknown'],
    ] as const)('상태가 %s면 %s를 반환한다', (status, expected) => {
      // Given
      const friend = createInvitedFriend({ status });

      // When
      const result = InvitedFriendPolicy.getPawPrintState(friend);

      // Then
      expect(result).toBe(expected);
    });
  });
});
