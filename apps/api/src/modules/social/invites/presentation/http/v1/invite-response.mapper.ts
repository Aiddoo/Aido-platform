import type { InviteRewardProgram } from "@aido/api/contracts/invite/v1";
import {
  INVITE_LINK_BASE_URL,
  INVITE_QUALIFICATION,
  INVITE_REWARD_CAPS,
  INVITEE_REWARDS,
  INVITER_REWARD_MILESTONES,
} from "@aido/api/vocabulary";

import { toIsoString } from "#api/shared/domain/time/instant";

import type { InviterProfileReadModel } from "../../../application/read-models/inviter-profile.read-model.js";
import type { MyInviteReadModel } from "../../../application/read-models/my-invite.read-model.js";
import type {
  InviteAvailabilityResponseDto,
  InvitePreviewResponseDto,
  MyInviteResponseDto,
} from "./invite.dto.js";

function toInviteLink(code: string): string {
  return `${INVITE_LINK_BASE_URL}/${code}`;
}

// 지급 계산이 쓰는 상수를 그대로 싣는다. 앱이 보상 숫자를 화면 문구에 따로 적지 않는다
function toRewardProgramResponse(): InviteRewardProgram {
  return {
    inviteeRewards: [...INVITEE_REWARDS],
    inviterRewardMilestones: INVITER_REWARD_MILESTONES.map((milestone) => ({
      ...milestone,
      rewards: [...milestone.rewards],
    })),
    minActiveDays: INVITE_QUALIFICATION.MIN_ACTIVE_DAYS,
    rewardCaps: {
      premiumDaysPer30Days: INVITE_REWARD_CAPS.PREMIUM_DAYS_PER_30_DAYS,
      premiumDaysTotal: INVITE_REWARD_CAPS.PREMIUM_DAYS_TOTAL,
    },
  };
}

export function toInviteAvailabilityResponse(isEnabled: boolean): InviteAvailabilityResponseDto {
  return { enabled: isEnabled };
}

export function toMyInviteResponse(myInvite: MyInviteReadModel): MyInviteResponseDto {
  return {
    code: myInvite.code,
    link: toInviteLink(myInvite.code),
    waitingCount: myInvite.waitingCount,
    qualifiedCount: myInvite.qualifiedCount,
    premiumDaysInWindow: myInvite.premiumDaysInWindow,
    totalPremiumDays: myInvite.totalPremiumDays,
    premiumCapState: myInvite.premiumCapState,
    nextMilestone:
      myInvite.nextMilestone == null
        ? null
        : {
            qualifiedCount: myInvite.nextMilestone.qualifiedCount,
            rewards: [...myInvite.nextMilestone.rewards],
          },
    rewardsEarned: [...myInvite.rewardsEarned],
    createdAt: toIsoString(myInvite.createdAt),
    rewardProgram: toRewardProgramResponse(),
  };
}

export function toInvitePreviewResponse(
  inviter: InviterProfileReadModel,
): InvitePreviewResponseDto {
  return {
    inviter: { name: inviter.name, profileImage: inviter.profileImage },
    rewardProgram: toRewardProgramResponse(),
  };
}
