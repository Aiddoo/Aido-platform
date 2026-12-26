import { zip } from "es-toolkit";

import type { ReminderNudgeAvailabilityReaderPort } from "#api/modules/social/reminder-nudges/social-reminder-nudges-queries.public";
import { clampPageSize, type CursorPage } from "#api/shared/application/cursor-page";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import { FriendshipId } from "../../domain/friendship-id.vo.js";
import type { FriendReaderPort } from "../ports/friend.reader.port.js";
import type { MutualFriendReaderPort } from "../ports/mutual-friend.reader.port.js";
import type { FriendListItemReadModel, FriendReadModel } from "../read-models/friend.read-model.js";

export interface GetFriendsQuery {
  readonly userId: string;
  readonly timezone: string;
  readonly cursor?: string;
  readonly size?: number;
  readonly search?: string;
}

export interface GetFriendsResult {
  readonly page: CursorPage<FriendListItemReadModel, string>;
  readonly totalCount: number;
}

export interface GetFriendsDependencies {
  readonly friendReader: Pick<FriendReaderPort, "listFriends">;
  // 전체 친구 수는 검색어와 상관없이 캐시한 친구 수다
  readonly mutualFriendReader: Pick<MutualFriendReaderPort, "countFriends">;
  readonly reminderNudgeAvailabilityReader: Pick<
    ReminderNudgeAvailabilityReaderPort,
    "listForReceivers"
  >;
  readonly clock: ClockPort;
}

export class GetFriendsUseCase {
  readonly #dependencies: GetFriendsDependencies;

  constructor(dependencies: GetFriendsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(query: GetFriendsQuery): Promise<GetFriendsResult> {
    const { friendReader, mutualFriendReader } = this.#dependencies;
    const size = clampPageSize(query.size);
    const userId = UserId.reconstitute(query.userId);
    const [page, totalCount] = await Promise.all([
      friendReader.listFriends({
        userId,
        afterFriendshipId: query.cursor == null ? null : FriendshipId.reconstitute(query.cursor),
        tagSearch: query.search ?? null,
        size,
      }),
      mutualFriendReader.countFriends(userId),
    ]);
    return {
      page: {
        ...page,
        items: await this.#withRemindNudgeAvailability(userId, page.items, query.timezone),
      },
      totalCount,
    };
  }

  async #withRemindNudgeAvailability(
    viewerId: UserId,
    friends: readonly FriendReadModel[],
    timezone: string,
  ): Promise<FriendListItemReadModel[]> {
    const { reminderNudgeAvailabilityReader, clock } = this.#dependencies;
    const now = clock.now();
    const availabilities = await reminderNudgeAvailabilityReader.listForReceivers({
      senderId: viewerId,
      receivers: friends.map((friend) => ({
        userId: UserId.reconstitute(friend.user.id),
        isFriend: true,
      })),
      today: localDateIn(now, timezone),
      now,
    });
    return zip(friends, availabilities).map(([friend, remindNudgeAvailability]) => ({
      ...friend,
      remindNudgeAvailability,
    }));
  }
}
