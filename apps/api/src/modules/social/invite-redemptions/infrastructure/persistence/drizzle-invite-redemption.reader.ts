import type { RedemptionStatus } from "@aido/api/vocabulary";
import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, count, eq, gt, lt, ne, notInArray, or, sql, type SQL, sum } from "drizzle-orm";

import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import {
  inviteActiveDay,
  inviteRedemption,
  rewardGrant,
} from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  InvitePair,
  InviteRedemptionReaderPort,
} from "../../application/ports/invite-redemption.reader.port.js";
import type { InviteRedemptionSummaryReadModel } from "../../application/read-models/invite-redemption-summary.read-model.js";
import type { QualifyReminderCandidateReadModel } from "../../application/read-models/qualify-reminder-candidate.read-model.js";
import type { InviteRedemptionId } from "../../domain/invite-redemption-id.vo.js";
import { INVITE_REWARD_MAX_ATTEMPTS } from "../../domain/invite-redemptions.constants.js";
import type { InviterRewardTotal } from "../../domain/invite-reward.domain-service.js";

@Injectable()
export class DrizzleInviteRedemptionReader implements InviteRedemptionReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async findPairById(redemptionId: InviteRedemptionId): Promise<InvitePair | null> {
    const row = await this.#db.query.inviteRedemption.findFirst({
      columns: { inviterId: true, inviteeId: true },
      where: { id: redemptionId.value },
    });
    if (row?.inviterId == null) {
      return null;
    }
    return {
      inviterId: UserId.reconstitute(row.inviterId),
      inviteeId: UserId.reconstitute(row.inviteeId),
    };
  }

  async summarizeByInviterId(inviterId: UserId): Promise<InviteRedemptionSummaryReadModel> {
    const groups = await this.#db
      .select({ status: inviteRedemption.status, total: count() })
      .from(inviteRedemption)
      .where(eq(inviteRedemption.inviterId, inviterId.value))
      .groupBy(inviteRedemption.status);
    const countOf = (status: RedemptionStatus) =>
      groups.find((group) => group.status === status)?.total ?? 0;
    return {
      joinedCount: countOf("JOINED"),
      qualifiedCount: countOf("QUALIFIED"),
      rewardedCount: countOf("REWARDED"),
      rejectedCount: countOf("REJECTED"),
    };
  }

  async summarizeInviterRewards(
    inviterId: UserId,
    windowStart: Temporal.Instant,
  ): Promise<InviterRewardTotal[]> {
    // 자기가 초대받아 얻은 보상은 초대한 사람의 상한에 포함하지 않는다
    const ownRedemption = this.#db
      .select({ id: inviteRedemption.id })
      .from(inviteRedemption)
      .where(eq(inviteRedemption.inviteeId, inviterId.value));
    const quantityWhen = (condition: SQL) =>
      sql`coalesce(${sum(rewardGrant.quantity)} filter (where ${condition}), 0)`.mapWith(Number);
    return this.#db
      .select({
        rewardType: rewardGrant.rewardType,
        quantityInWindow: quantityWhen(gt(rewardGrant.createdAt, windowStart)),
        totalQuantity: sql`coalesce(${sum(rewardGrant.quantity)}, 0)`.mapWith(Number),
        appliedQuantity: quantityWhen(eq(rewardGrant.status, "APPLIED")),
      })
      .from(rewardGrant)
      .where(
        and(
          eq(rewardGrant.recipientId, inviterId.value),
          eq(rewardGrant.sourceType, "INVITE_REDEMPTION"),
          notInArray(rewardGrant.sourceId, ownRedemption),
          // 자동 재시도를 다 쓴 FAILED는 받지 못한 보상이라 상한을 차지하지 않는다
          or(
            ne(rewardGrant.status, "FAILED"),
            lt(rewardGrant.attempts, INVITE_REWARD_MAX_ATTEMPTS),
          ),
        ),
      )
      .groupBy(rewardGrant.rewardType)
      .orderBy(rewardGrant.rewardType);
  }

  async listQualifyReminderCandidates(params: {
    readonly now: Temporal.Instant;
    readonly expiresBefore: Temporal.Instant;
    readonly after: Pick<QualifyReminderCandidateReadModel, "expiresAt" | "redemptionId"> | null;
    readonly limit: number;
  }): Promise<QualifyReminderCandidateReadModel[]> {
    const { after } = params;
    const rows = await this.#db.query.inviteRedemption.findMany({
      columns: { id: true, timezone: true, expiresAt: true },
      where: {
        status: "JOINED",
        qualifyReminderSentAt: { isNull: true },
        inviterId: { isNotNull: true },
        inviterRewardEligible: true,
        expiresAt: { gt: params.now, lte: params.expiresBefore },
        ...(after != null && {
          OR: [
            { expiresAt: { gt: after.expiresAt } },
            { expiresAt: { eq: after.expiresAt }, id: { gt: after.redemptionId } },
          ],
        }),
      },
      extras: { activeDayCount: this.#activeDayCount() },
      orderBy: { expiresAt: "asc", id: "asc" },
      limit: params.limit,
    });
    return rows.map((row) => ({
      redemptionId: row.id,
      timezone: row.timezone,
      expiresAt: row.expiresAt,
      activeDayCount: row.activeDayCount,
    }));
  }

  #activeDayCount() {
    return (redemption: typeof inviteRedemption) =>
      this.#db.$count(inviteActiveDay, eq(inviteActiveDay.redemptionId, redemption.id));
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
