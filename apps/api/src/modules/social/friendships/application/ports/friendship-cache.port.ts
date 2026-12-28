import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export abstract class FriendshipCachePort {
  abstract wrapFriendCount(userId: UserId, factory: () => Promise<number>): Promise<number>;
  abstract invalidateFriendCounts(userIds: readonly UserId[]): Promise<void>;
}
