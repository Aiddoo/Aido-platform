import { UserMutationLockPort } from "#api/modules/identity/users/identity-users.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export class FakeUserMutationLock extends UserMutationLockPort {
  readonly #knownUserIds: ReadonlySet<string>;

  constructor(knownUserIds: readonly string[]) {
    super();
    this.#knownUserIds = new Set(knownUserIds);
  }

  async lockByIds(userIds: readonly UserId[]): Promise<ReadonlySet<string>> {
    return new Set(
      userIds
        .map((id) => id.value)
        .filter((id) => this.#knownUserIds.has(id))
        .toSorted(),
    );
  }

  async lockById(userId: UserId): Promise<boolean> {
    return this.#knownUserIds.has(userId.value);
  }
}
