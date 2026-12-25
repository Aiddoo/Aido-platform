import { REDEMPTION_STATUS, type RedemptionStatus } from "@aido/api/vocabulary";
import { zip } from "es-toolkit";
import { match } from "ts-pattern";

import type { MutualFriendReaderPort } from "#api/modules/social/friendships/social-friendships.public";
import {
  assertInviteEnabled,
  type InviteConfigPort,
} from "#api/modules/social/invites/social-invites.public";
import type { ReminderNudgeAvailabilityReaderPort } from "#api/modules/social/reminder-nudges/social-reminder-nudges-queries.public";
import { clampPageSize } from "#api/shared/application/cursor-page";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import type { InviteRedemptionReaderPort } from "../ports/invite-redemption.reader.port.js";
import type { InvitedFriendReaderPort } from "../ports/invited-friend.reader.port.js";
import type { InviteRedemptionSummaryReadModel } from "../read-models/invite-redemption-summary.read-model.js";
import type {
  InvitedFriendListItemReadModel,
  InvitedFriendReadModel,
  InvitedFriendsPageReadModel,
} from "../read-models/invited-friend.read-model.js";

export interface GetInvitedFriendsQuery {
  readonly inviterId: string;
  readonly timezone: string;
  /** 마지막으로 받은 초대받은 사람 userId */
  readonly cursor?: string;
  readonly size?: number;
  /** 없으면 모든 상태 */
  readonly status?: RedemptionStatus;
}

export interface GetInvitedFriendsDependencies {
  readonly inviteRedemptionReader: Pick<InviteRedemptionReaderPort, "summarizeByInviterId">;
  readonly invitedFriendReader: Pick<InvitedFriendReaderPort, "listInvitedFriends">;
  readonly inviteConfig: Pick<InviteConfigPort, "isEnabled">;
  readonly mutualFriendReader: Pick<MutualFriendReaderPort, "getMutualFriendIds">;
  readonly reminderNudgeAvailabilityReader: Pick<
    ReminderNudgeAvailabilityReaderPort,
    "listForReceivers"
  >;
  readonly clock: ClockPort;
}

/** 상태로 거르면 그 상태의 수, 아니면 전체 수를 같은 집계에서 고른다. */
function countOf(
  summary: InviteRedemptionSummaryReadModel,
  status: RedemptionStatus | null,
): number {
  if (status == null) {
    return (
      summary.joinedCount + summary.qualifiedCount + summary.rewardedCount + summary.rejectedCount
    );
  }
  return match(status)
    .with(REDEMPTION_STATUS.JOINED, () => summary.joinedCount)
    .with(REDEMPTION_STATUS.QUALIFIED, () => summary.qualifiedCount)
    .with(REDEMPTION_STATUS.REWARDED, () => summary.rewardedCount)
    .with(REDEMPTION_STATUS.REJECTED, () => summary.rejectedCount)
    .exhaustive();
}

/** 한 페이지를 한 문장으로 읽고 전체 수는 상태별 집계 한 번에서, 리마인드 콕 상태는 페이지마다 한 번에 붙인다. */
export class GetInvitedFriendsUseCase {
  readonly #dependencies: GetInvitedFriendsDependencies;

  constructor(dependencies: GetInvitedFriendsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(query: GetInvitedFriendsQuery): Promise<InvitedFriendsPageReadModel> {
    const { inviteRedemptionReader, invitedFriendReader, inviteConfig } = this.#dependencies;
    assertInviteEnabled(inviteConfig);

    const inviterId = UserId.reconstitute(query.inviterId);
    const size = clampPageSize(query.size);
    const status = query.status ?? null;
    const [page, summary] = await Promise.all([
      invitedFriendReader.listInvitedFriends({
        inviterId,
        afterInviteeId: query.cursor == null ? null : UserId.reconstitute(query.cursor),
        status,
        size,
      }),
      inviteRedemptionReader.summarizeByInviterId(inviterId),
    ]);

    return {
      ...page,
      items: await this.#toListItems(inviterId, page.items, query.timezone),
      totalCount: countOf(summary, status),
    };
  }

  // 초대한 친구는 친구를 끊거나 차단해도 목록에 남아 지금도 친구인지를 함께 본다
  async #toListItems(
    inviterId: UserId,
    invitedFriends: readonly InvitedFriendReadModel[],
    timezone: string,
  ): Promise<InvitedFriendListItemReadModel[]> {
    if (invitedFriends.length === 0) {
      return [];
    }
    const { mutualFriendReader, reminderNudgeAvailabilityReader, clock } = this.#dependencies;
    const friendIds = await mutualFriendReader.getMutualFriendIds(inviterId);
    const mutualFriendIds = new Set(friendIds.map((friendId) => friendId.value));
    const now = clock.now();
    const availabilities = await reminderNudgeAvailabilityReader.listForReceivers({
      senderId: inviterId,
      receivers: invitedFriends.map(({ userId }) => ({
        userId: UserId.reconstitute(userId),
        isFriend: mutualFriendIds.has(userId),
      })),
      today: localDateIn(now, timezone),
      now,
    });
    return zip(invitedFriends, availabilities).map(([invitedFriend, remindNudgeAvailability]) => ({
      ...invitedFriend,
      remindNudgeAvailability,
    }));
  }
}
