import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

// 친구 여부와 알림 수신자 목록은 접근 권한이므로 직접 읽고, 화면에 표시할 친구 수만 캐시한다.
export abstract class MutualFriendReaderPort {
  abstract isMutualFriend(userId: UserId, targetUserId: UserId): Promise<boolean>;
  abstract countFriends(userId: UserId): Promise<number>;
  // 친구 요청·초대의 한도 검사와 같은 개수(countMutualFriends)다
  abstract countCurrentFriends(userId: UserId): Promise<number>;
  abstract getMutualFriendIds(userId: UserId): Promise<UserId[]>;
  // 알림에 쓰는 이름이다. 이름이 없으면 Aido ID(userTag)다
  abstract getUserDisplayName(userId: UserId): Promise<string>;
}
