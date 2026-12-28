import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { UserStatus } from "../../../users/domain/users.constants.js";

// 요청마다 세션을 확인하는 데 쓰는 칸만 있다
export interface SessionAuthenticationReadModel {
  readonly userId: UserId;
  readonly expiresAt: Temporal.Instant;
  readonly revokedAt: Temporal.Instant | null;
  readonly userStatus: UserStatus;
  readonly userDeletedAt: Temporal.Instant | null;
}
