import { instantSchema } from '@src/shared/date/instant';
import { cursorPageSchema } from '@src/shared/domains/cursor-page.model';
import { nudgeAvailabilitySchema } from '@src/shared/domains/nudge-availability.model';
import { userSummarySchema } from '@src/shared/domains/user-summary.model';
import { z } from 'zod';

export const friendUserSchema = userSummarySchema.extend({
  followId: z.string(),
  friendsSince: instantSchema,
  /** 오늘 할 일이 없는 친구에게 보내는 콕. 친구에게 오늘 할 일이 있으면 UNAVAILABLE이다 */
  remindNudgeAvailability: nudgeAvailabilitySchema,
});
export type FriendUser = z.infer<typeof friendUserSchema>;

export const friendUserPageSchema = cursorPageSchema(friendUserSchema, z.string()).extend({
  totalCount: z.number(),
});
export type FriendUserPage = z.infer<typeof friendUserPageSchema>;

interface FriendCapacity {
  friendCount: number;
  /** 서버가 준 친구 한도. 한도가 없는 요금제면 null이다 */
  limit: number | null;
}

/** 한도보다 많은 친구(프리미엄이 끝난 사람)도 다 찬 것이다 */
export function isFriendLimitReached({ friendCount, limit }: FriendCapacity): boolean {
  return limit != null && limit <= friendCount;
}
