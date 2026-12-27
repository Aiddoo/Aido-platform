import { PREMIUM_CAP_STATE } from '@aido/api/vocabulary';
import { match } from 'ts-pattern';
import { z } from 'zod';

import { inviteMilestoneSchema } from './invite-milestone.model';
import { inviteRewardProgramSchema } from './invite-reward-program.model';
import { InviteRewardPolicy, inviteRewardSchema } from './invite-reward.model';

export const inviteSchema = z.object({
  code: z.string(),
  link: z.url(),
  waitingCount: z.int().nonnegative(),
  qualifiedCount: z.int().nonnegative(),
  premiumCapState: z.enum(PREMIUM_CAP_STATE),
  // 서버는 다음 단계의 반복 주기를 싣지 않는다
  nextMilestone: inviteMilestoneSchema.omit({ repeatEvery: true }).nullable(),
  rewardsEarned: z.array(inviteRewardSchema),
  rewardProgram: inviteRewardProgramSchema,
});
export type Invite = z.infer<typeof inviteSchema>;

function calculateRemainingInvites(qualifiedCount: number, targetCount: number) {
  return Math.max(targetCount - qualifiedCount, 0);
}

export const InvitePolicy = {
  findRemainingToNextMilestone(invite: Invite): number | null {
    return invite.nextMilestone == null
      ? null
      : calculateRemainingInvites(invite.qualifiedCount, invite.nextMilestone.qualifiedCount);
  },

  // 다음 발자국에서 받는 프리미엄 일수(없으면 0)
  getNextPremiumDays(invite: Invite): number {
    return invite.nextMilestone == null
      ? 0
      : InviteRewardPolicy.getPremiumDays(invite.nextMilestone.rewards);
  },

  getNextFriendSlots(invite: Invite): number {
    return invite.nextMilestone == null
      ? 0
      : InviteRewardPolicy.getFriendSlots(invite.nextMilestone.rewards);
  },

  getEarnedPremiumDays(invite: Invite): number {
    return InviteRewardPolicy.getPremiumDays(invite.rewardsEarned);
  },

  getEarnedFriendSlots(invite: Invite): number {
    return InviteRewardPolicy.getFriendSlots(invite.rewardsEarned);
  },

  /** 가입까지 마친 친구. 발자국을 찍은 친구와 기다리는 친구를 함께 센다 */
  getInvitedCount(invite: Invite): number {
    return invite.qualifiedCount + invite.waitingCount;
  },

  hasInvitedAnyone(invite: Invite): boolean {
    return 0 < this.getInvitedCount(invite);
  },

  hasNewPawPrints(invite: Invite, celebratedCount: number): boolean {
    return invite.qualifiedCount > celebratedCount;
  },

  // 진행 안내가 말할 상황(문구는 화면이 고른다). 상한은 서버의 premiumCapState를 따른다
  getProgress(
    invite: Invite,
  ): 'total-cap-reached' | 'monthly-cap-reached' | 'not-started' | 'in-progress' {
    return match({
      premiumCapState: invite.premiumCapState,
      hasPawPrint: invite.qualifiedCount > 0,
    })
      .with(
        { premiumCapState: PREMIUM_CAP_STATE.TOTAL_REACHED },
        () => 'total-cap-reached' as const,
      )
      .with(
        { premiumCapState: PREMIUM_CAP_STATE.WINDOW_REACHED },
        () => 'monthly-cap-reached' as const,
      )
      .with({ hasPawPrint: false }, () => 'not-started' as const)
      .with({ hasPawPrint: true }, () => 'in-progress' as const)
      .exhaustive();
  },

  // 지금은 초대로 프리미엄을 더 받지 못한다. 친구 자리는 발자국마다 계속 늘어난다
  isPremiumCapReached(invite: Invite): boolean {
    return invite.premiumCapState !== PREMIUM_CAP_STATE.AVAILABLE;
  },
};
