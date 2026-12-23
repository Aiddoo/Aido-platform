import type { rewardGrant } from "#api/platform/database/schema/index";

import { RewardGrant } from "../../domain/reward-grant.entity.js";

type RewardGrantRow = typeof rewardGrant.$inferSelect;

// lastErrorCode 칸 길이
const ERROR_CODE_MAX_LENGTH = 100;

export function toRewardGrant(row: RewardGrantRow): RewardGrant {
  return RewardGrant.reconstitute(row);
}

export function toRewardGrantRow(grant: RewardGrant): RewardGrantRow {
  const primitives = grant.toPrimitives();
  return {
    ...primitives,
    lastErrorCode: primitives.lastErrorCode?.slice(0, ERROR_CODE_MAX_LENGTH) ?? null,
  };
}
