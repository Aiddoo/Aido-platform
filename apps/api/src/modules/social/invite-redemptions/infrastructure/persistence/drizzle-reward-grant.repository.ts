import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, asc, eq, gt, inArray, lt, lte } from "drizzle-orm";

import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { rewardGrant } from "#api/platform/database/schema/index";

import { RewardGrantRepositoryPort } from "../../application/ports/reward-grant.repository.port.js";
import { InviteRedemptionId } from "../../domain/invite-redemption-id.vo.js";
import type { RewardGrantId } from "../../domain/reward-grant-id.vo.js";
import type { RewardGrant } from "../../domain/reward-grant.entity.js";
import { toRewardGrant, toRewardGrantRow } from "./reward-grant-row.mapper.js";

@Injectable()
export class DrizzleRewardGrantRepository implements RewardGrantRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async addPending(grants: readonly RewardGrant[]): Promise<number> {
    if (grants.length === 0) {
      return 0;
    }
    const inserted = await this.#db
      .insert(rewardGrant)
      .values(grants.map(toRewardGrantRow))
      .onConflictDoNothing({
        target: [
          rewardGrant.sourceType,
          rewardGrant.sourceId,
          rewardGrant.recipientId,
          rewardGrant.rewardType,
        ],
      })
      .returning({ id: rewardGrant.id });
    return inserted.length;
  }

  async listByRedemptionId(redemptionId: InviteRedemptionId): Promise<RewardGrant[]> {
    const rows = await this.#db.query.rewardGrant.findMany({
      where: { sourceType: "INVITE_REDEMPTION", sourceId: redemptionId.value },
      orderBy: { id: "asc" },
    });
    return rows.map(toRewardGrant);
  }

  async findByIdForUpdate(grantId: RewardGrantId): Promise<RewardGrant | null> {
    const [row] = await this.#db
      .select()
      .from(rewardGrant)
      .where(eq(rewardGrant.id, grantId.value))
      .limit(1)
      .for("update");
    return row == null ? null : toRewardGrant(row);
  }

  async save(grant: RewardGrant): Promise<void> {
    const { id, status, attempts, lastErrorCode, appliedAt, updatedAt } = toRewardGrantRow(grant);
    await this.#db
      .update(rewardGrant)
      .set({ status, attempts, lastErrorCode, appliedAt, updatedAt })
      .where(eq(rewardGrant.id, id));
  }

  async listRetryableRedemptionIds(params: {
    readonly maxAttempts: number;
    readonly createdBefore: Temporal.Instant;
    readonly afterRedemptionId: InviteRedemptionId | null;
    readonly limit: number;
  }): Promise<InviteRedemptionId[]> {
    // 수락 한 건의 지급 여러 개를 sourceId로 묶어 keyset으로 넘긴다
    const groups = await this.#db
      .select({ sourceId: rewardGrant.sourceId })
      .from(rewardGrant)
      .where(
        and(
          eq(rewardGrant.sourceType, "INVITE_REDEMPTION"),
          inArray(rewardGrant.status, ["PENDING", "FAILED"]),
          lt(rewardGrant.attempts, params.maxAttempts),
          lte(rewardGrant.createdAt, params.createdBefore),
          params.afterRedemptionId == null
            ? undefined
            : gt(rewardGrant.sourceId, params.afterRedemptionId.value),
        ),
      )
      .groupBy(rewardGrant.sourceId)
      .orderBy(asc(rewardGrant.sourceId))
      .limit(params.limit);
    return groups.map((group) => InviteRedemptionId.reconstitute(group.sourceId));
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
