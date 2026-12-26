import { REDEEM_OUTCOME } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import { toIsoString } from "#api/shared/domain/time/instant";

import type { InviteRedeemResultReadModel } from "../../../application/read-models/invite-redeem-result.read-model.js";
import type {
  InvitedFriendListItemReadModel,
  InvitedFriendsPageReadModel,
} from "../../../application/read-models/invited-friend.read-model.js";
import type {
  InvitedFriendsListResponseDto,
  RedeemInviteResponseDto,
} from "./invite-redemption.dto.js";

export function toRedeemInviteResponse(
  result: InviteRedeemResultReadModel,
): RedeemInviteResponseDto {
  return match(result)
    .returnType<RedeemInviteResponseDto>()
    .with({ outcome: REDEEM_OUTCOME.REDEEMED }, (redeemed) => ({
      outcome: REDEEM_OUTCOME.REDEEMED,
      inviter: redeemed.inviter,
      friendship: redeemed.friendship,
      rewards: [...redeemed.rewards],
      isReplay: redeemed.isReplay,
    }))
    .with({ outcome: REDEEM_OUTCOME.CONNECTED }, (connected) => ({
      outcome: REDEEM_OUTCOME.CONNECTED,
      inviter: connected.inviter,
      friendship: connected.friendship,
    }))
    .with({ outcome: REDEEM_OUTCOME.ALREADY_FRIENDS }, (unchanged) => ({
      outcome: REDEEM_OUTCOME.ALREADY_FRIENDS,
      inviter: unchanged.inviter,
    }))
    .exhaustive();
}

function toInvitedFriendResponse(
  friend: InvitedFriendListItemReadModel,
): InvitedFriendsListResponseDto["items"][number] {
  const { state, availableAt } = friend.remindNudgeAvailability;
  return {
    userId: friend.userId,
    name: friend.name,
    userTag: friend.userTag,
    profileImage: friend.profileImage,
    status: friend.status,
    activeDayCount: friend.activeDayCount,
    joinedAt: toIsoString(friend.joinedAt),
    qualifiedAt: friend.qualifiedAt == null ? null : toIsoString(friend.qualifiedAt),
    rejectionReason: friend.rejectionReason,
    expiresAt: friend.expiresAt == null ? null : toIsoString(friend.expiresAt),
    remindNudgeAvailability: {
      state,
      availableAt: availableAt == null ? null : toIsoString(availableAt),
    },
  };
}

// 출시 앱이 읽는 친구 목록 모양({ items, totalCount, hasMore })을 그대로 만든다
export function toInvitedFriendsListResponse(
  page: InvitedFriendsPageReadModel,
): InvitedFriendsListResponseDto {
  return {
    items: page.items.map(toInvitedFriendResponse),
    totalCount: page.totalCount,
    hasMore: page.pagination.hasNext,
  };
}
