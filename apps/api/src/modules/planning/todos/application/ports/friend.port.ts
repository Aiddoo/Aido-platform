import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export abstract class FriendPort {
  abstract isMutualFriend(userId: UserId, targetUserId: UserId): Promise<boolean>;
  abstract getMutualFriendIds(userId: UserId): Promise<string[]>;
  abstract getUserDisplayName(userId: UserId): Promise<string>;
}
