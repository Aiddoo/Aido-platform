import { z } from 'zod';

import { InviteMilestonePolicy, inviteMilestoneSchema } from './invite-milestone.model';
import { InviteRewardPolicy, inviteRewardSchema } from './invite-reward.model';

// 모두에게 같은 보상 규칙. 숫자는 서버가 정하고 화면은 받은 값으로만 말한다
export const inviteRewardProgramSchema = z.object({
  inviteeRewards: z.array(inviteRewardSchema),
  inviterRewardMilestones: z.array(inviteMilestoneSchema),
  /** 발자국이 찍히기까지 할 일을 끝낸 서로 다른 날짜 수 */
  minActiveDays: z.int().positive(),
  rewardCaps: z.object({
    premiumDaysPer30Days: z.int().positive(),
    premiumDaysTotal: z.int().positive(),
  }),
});
export type InviteRewardProgram = z.infer<typeof inviteRewardProgramSchema>;

export const InviteRewardProgramPolicy = {
  getInviteePremiumDays(program: InviteRewardProgram): number {
    return InviteRewardPolicy.getPremiumDays(program.inviteeRewards);
  },

  // 첫 발자국에 초대한 사람이 받는 일수. 단계가 없으면 0이다
  getInviterPremiumDays(program: InviteRewardProgram): number {
    const [firstMilestone] = program.inviterRewardMilestones;
    return firstMilestone == null ? 0 : InviteMilestonePolicy.getPremiumDays(firstMilestone);
  },
};
