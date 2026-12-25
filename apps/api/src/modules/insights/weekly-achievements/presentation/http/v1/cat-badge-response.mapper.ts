import type { CatBadgeListResponse } from "@aido/api/contracts/cat-badge/v1";

import { toIsoString } from "#api/shared/domain/time/instant";

import type { CatBadgeReadModel } from "../../../application/read-models/cat-badge.read-model.js";

export function toCatBadgeListResponse(
  catBadges: readonly CatBadgeReadModel[],
): CatBadgeListResponse {
  return {
    items: catBadges.map((catBadge) => ({
      id: catBadge.id,
      goalType: catBadge.goalType,
      targetCount: catBadge.targetCount,
      currentCount: catBadge.currentCount,
      achievedAt: catBadge.achievedAt == null ? null : toIsoString(catBadge.achievedAt),
    })),
  };
}
