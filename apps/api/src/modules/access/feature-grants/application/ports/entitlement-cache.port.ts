import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { AccessSnapshotReadModel } from "../read-models/access-snapshot.read-model.js";

export abstract class EntitlementCachePort {
  abstract wrap(
    userId: UserId,
    factory: () => Promise<AccessSnapshotReadModel>,
  ): Promise<AccessSnapshotReadModel>;
}
