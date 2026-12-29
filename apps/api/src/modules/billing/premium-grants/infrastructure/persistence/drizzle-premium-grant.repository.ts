import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, eq, exists, gt, isNull, lte, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { validStoreEntitlementCondition } from "#api/modules/billing/subscriptions/billing-subscriptions-persistence.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { premiumGrant, subscription } from "#api/platform/database/schema/billing.schema";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { instantToDate } from "#api/shared/domain/time/instant";

import type {
  ListPremiumGrantUsersToReconcileParams,
  PremiumGrantRepositoryPort,
} from "../../application/ports/premium-grant.repository.port.js";
import type { PremiumGrant } from "../../domain/premium-grant.aggregate.js";
import { toPremiumGrant, toPremiumGrantRow } from "./premium-grant-row.mapper.js";

const grantOf = alias(premiumGrant, "grant");
const currentOf = alias(premiumGrant, "current");
const storeOf = alias(subscription, "store");

const excluded = alias(premiumGrant, "excluded");

@Injectable()
export class DrizzlePremiumGrantRepository implements PremiumGrantRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async listOpenByUserId(userId: UserId): Promise<PremiumGrant[]> {
    const rows = await this.#db.query.premiumGrant.findMany({
      where: { userId: userId.value, status: { in: ["BANKED", "ACTIVE"] } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map(toPremiumGrant);
  }

  async findBySourceKey(sourceKey: string): Promise<PremiumGrant | null> {
    const row = await this.#db.query.premiumGrant.findFirst({ where: { sourceKey } });
    return row == null ? null : toPremiumGrant(row);
  }

  async findLastEndedAt(userId: UserId): Promise<Temporal.Instant | null> {
    const row = await this.#db.query.premiumGrant.findFirst({
      columns: { endsAt: true },
      where: { userId: userId.value, status: "ENDED", endsAt: { isNotNull: true } },
      orderBy: { endsAt: "desc" },
    });
    return row?.endsAt ?? null;
  }

  async insertNew(grants: readonly PremiumGrant[]): Promise<number> {
    if (grants.length === 0) {
      return 0;
    }
    const inserted = await this.#db
      .insert(premiumGrant)
      .values(grants.map(toPremiumGrantRow))
      .onConflictDoNothing({ target: premiumGrant.sourceKey })
      .returning({ id: premiumGrant.id });
    return inserted.length;
  }

  async save(grant: PremiumGrant): Promise<void> {
    await this.saveAll([grant]);
  }

  async saveAll(grants: readonly PremiumGrant[]): Promise<void> {
    if (grants.length === 0) {
      return;
    }
    await this.#db
      .insert(premiumGrant)
      .values(grants.map(toPremiumGrantRow))
      .onConflictDoUpdate({
        target: premiumGrant.id,
        set: {
          status: excluded.status,
          startsAt: excluded.startsAt,
          endsAt: excluded.endsAt,
          updatedAt: excluded.updatedAt,
        },
      });
  }

  async listUserIdsToReconcile(params: ListPremiumGrantUsersToReconcileParams): Promise<UserId[]> {
    // planPremiumReconciliation이 바꿀 것이 있는 사용자만 고른다(끝낼 기간, 시작할 기간,
    // 스토어가 유효해 다시 쌓거나 끊을 기간). 정책보다 넓게 고르면 같은 사용자를 실행마다 헛되이 다시 잠근다.
    const rows = await this.#db
      .selectDistinct({ userId: grantOf.userId })
      .from(grantOf)
      .where(
        and(
          or(
            and(eq(grantOf.status, "ACTIVE"), lte(grantOf.endsAt, params.now)),
            and(
              eq(grantOf.status, "BANKED"),
              notExists(this.#validStoreOfGrantUser(params.now)),
              notExists(
                this.#db
                  .select({ one: sql`1` })
                  .from(currentOf)
                  .where(
                    and(
                      eq(currentOf.userId, grantOf.userId),
                      eq(currentOf.status, "ACTIVE"),
                      gt(currentOf.endsAt, params.now),
                    ),
                  ),
              ),
            ),
            and(
              eq(grantOf.status, "ACTIVE"),
              gt(grantOf.endsAt, params.now),
              exists(this.#validStoreOfGrantUser(params.now)),
            ),
          ),
          params.afterUserId == null ? undefined : gt(grantOf.userId, params.afterUserId.value),
        ),
      )
      .orderBy(grantOf.userId)
      .limit(params.limit);
    return rows.map((row) => UserId.reconstitute(row.userId));
  }

  get #db() {
    return this.#transactionHost.tx;
  }

  // 보상 기간 사용자가 소유한 스토어 행이다. 최종 판단은 resolvePremiumAccess가 같은 규칙으로 다시 한다
  #storeOfGrantUser() {
    return and(eq(storeOf.userId, grantOf.userId), isNull(storeOf.deletedAt));
  }

  // isStoreEntitlementValid와 같은 조건(웹훅 대기 유예·결제 유예 포함). SQL은 subscriptions slice가 소유한다
  #validStoreOfGrantUser(at: Temporal.Instant) {
    return this.#db
      .select({ one: sql`1` })
      .from(storeOf)
      .where(
        and(this.#storeOfGrantUser(), validStoreEntitlementCondition(storeOf, instantToDate(at))),
      );
  }
}
