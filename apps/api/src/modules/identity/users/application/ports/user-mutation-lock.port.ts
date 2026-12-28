import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export abstract class UserMutationLockPort {
  abstract lockById(userId: UserId): Promise<boolean>;
  /** 사용자 ID 순서로 잠근다. 중복과 존재하지 않는 ID는 결과에서 빠진다. */
  abstract lockByIds(userIds: readonly UserId[]): Promise<ReadonlySet<string>>;
}
