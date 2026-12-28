import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { CurrentUserProfileReadModel } from "../read-models/current-user.read-model.js";

export interface CachedUserProfile extends CurrentUserProfileReadModel {
  readonly id: UserId;
}

export abstract class UserProfileCachePort {
  abstract wrapUserProfile(
    userId: UserId,
    factory: () => Promise<CachedUserProfile | null>,
  ): Promise<CachedUserProfile | null>;
}
