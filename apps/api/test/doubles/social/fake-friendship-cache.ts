import { FriendshipCachePort } from "#api/modules/social/friendships/application/ports/friendship-cache.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export class FakeFriendshipCache extends FriendshipCachePort {
  readonly friendCounts = new Map<string, number>();
  readonly invalidated: string[] = [];

  async wrapFriendCount(userId: UserId, factory: () => Promise<number>): Promise<number> {
    const cached = this.friendCounts.get(userId.value);
    if (cached != null) {
      return cached;
    }
    const count = await factory();
    this.friendCounts.set(userId.value, count);
    return count;
  }

  async invalidateFriendCounts(userIds: readonly UserId[]): Promise<void> {
    for (const userId of userIds) {
      this.friendCounts.delete(userId.value);
      this.invalidated.push(userId.value);
    }
  }
}
