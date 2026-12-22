import type { FOLLOW_STATUSES } from "@aido/api/vocabulary";

import { ValueObject } from "#api/shared/domain/model/value-object";

export type FriendshipStatusValue = (typeof FOLLOW_STATUSES)[number];

export class FriendshipStatus extends ValueObject<FriendshipStatusValue> {
  static reconstitute(raw: FriendshipStatusValue): FriendshipStatus {
    return new FriendshipStatus(raw);
  }

  isPending(): boolean {
    return this.value === "PENDING";
  }

  isAccepted(): boolean {
    return this.value === "ACCEPTED";
  }
}
