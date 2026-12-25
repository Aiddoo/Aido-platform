import {
  INVITE_QUALIFICATION,
  REDEMPTION_REJECTION_REASON,
  REDEMPTION_STATUS,
  REDEMPTION_STATUS_UNKNOWN,
} from '@aido/api/vocabulary';
import { DAY_MS } from '@src/shared/constants/time-units';
import { type Instant, instantSchema, toEpochMs } from '@src/shared/date/instant';
import { cursorPageSchema } from '@src/shared/domains/cursor-page.model';
import { nudgeAvailabilitySchema } from '@src/shared/domains/nudge-availability.model';
import { userSummarySchema } from '@src/shared/domains/user-summary.model';
import { match } from 'ts-pattern';
import { z } from 'zod';

// 모르는 새 상태·사유는 응답을 읽을 때 UNKNOWN·null로 바꿔 둔다
export const invitedFriendSchema = userSummarySchema.extend({
  status: z.union([z.enum(REDEMPTION_STATUS), z.literal(REDEMPTION_STATUS_UNKNOWN)]),
  activeDayCount: z.int().nonnegative(),
  joinedAt: instantSchema,
  qualifiedAt: instantSchema.nullable(),
  rejectionReason: z.enum(REDEMPTION_REJECTION_REASON).nullable(),
  /** 사용 시작을 기다리는 마감. 기다리는 친구에게만 있다 */
  expiresAt: instantSchema.nullable(),
  /** 친구가 아니거나 오늘 할 일이 있으면 UNAVAILABLE이다 */
  remindNudgeAvailability: nudgeAvailabilitySchema,
});
export type InvitedFriend = z.infer<typeof invitedFriendSchema>;

const invitedFriendPageSchema = cursorPageSchema(invitedFriendSchema, z.string()).extend({
  totalCount: z.number(),
});
export type InvitedFriendPage = z.infer<typeof invitedFriendPageSchema>;

export function orderByJoinedAtDesc(friend: InvitedFriend): number {
  return -toEpochMs(friend.joinedAt);
}

/** 발자국을 기다리는 친구가 앞에 온다. orderByJoinedAtDesc와 함께 쓴다 */
export function orderByWaitingFirst(friend: InvitedFriend): 1 | 0 {
  return friend.status === REDEMPTION_STATUS.JOINED ? 0 : 1;
}

export const InvitedFriendPolicy = {
  hasStartedActiveDays(friend: InvitedFriend): boolean {
    return friend.activeDayCount > 0;
  },

  // 발자국이 찍히기까지 할 일을 더 끝내야 하는 날 수
  getActiveDaysLeft(friend: InvitedFriend): number {
    return Math.max(INVITE_QUALIFICATION.MIN_ACTIVE_DAYS - friend.activeDayCount, 0);
  },

  // 서버가 정한 마감까지 남은 날. 하루가 덜 남아도 1일이고, 마감이 지났으면 0이다
  findDaysUntilExpiry(friend: InvitedFriend, now: Instant): number | null {
    return friend.expiresAt == null
      ? null
      : Math.max(Math.ceil((toEpochMs(friend.expiresAt) - toEpochMs(now)) / DAY_MS), 0);
  },

  // 발자국을 찍었는지, 기다리는 중인지, 보상에서 빠졌는지
  getPawPrintState(friend: InvitedFriend): 'unknown' | 'stamped' | 'waiting' | 'excluded' {
    return match(friend.status)
      .with(REDEMPTION_STATUS.QUALIFIED, REDEMPTION_STATUS.REWARDED, () => 'stamped' as const)
      .with(REDEMPTION_STATUS.JOINED, () => 'waiting' as const)
      .with(REDEMPTION_STATUS.REJECTED, () => 'excluded' as const)
      .with(REDEMPTION_STATUS_UNKNOWN, () => 'unknown' as const)
      .exhaustive();
  },
};
