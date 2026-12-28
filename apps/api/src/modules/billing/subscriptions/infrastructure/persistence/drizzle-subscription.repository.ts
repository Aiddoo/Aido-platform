import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { subscription } from "#api/platform/database/schema/billing.schema";
import { nextSequenceValue } from "#api/platform/database/sequence";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { ENTITLED_STORE_STATUSES } from "../../../shared/domain/store-renewal-grace.domain-service.js";
import type { SubscriptionRepositoryPort } from "../../application/ports/subscription.repository.port.js";
import type { StoreSubscriptionId } from "../../domain/store-subscription-id.vo.js";
import { SubscriptionId } from "../../domain/subscription-id.vo.js";
import type { Subscription } from "../../domain/subscription.aggregate.js";
import { toSubscription, toSubscriptionRow } from "./subscription-row.mapper.js";

@Injectable()
export class DrizzleSubscriptionRepository implements SubscriptionRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async nextId(): Promise<SubscriptionId> {
    return SubscriptionId.reconstitute(await nextSequenceValue(this.#db, subscription.id));
  }

  async findOwnerId(storeSubscriptionId: StoreSubscriptionId): Promise<UserId | null> {
    const [owner] = await this.#db
      .select({ userId: subscription.userId })
      .from(subscription)
      .where(eq(subscription.storeSubscriptionId, storeSubscriptionId.value))
      .limit(1);
    return owner == null ? null : UserId.reconstitute(owner.userId);
  }

  async findByStoreSubscriptionId(
    storeSubscriptionId: StoreSubscriptionId,
  ): Promise<Subscription | null> {
    const [chain] = await this.#readChains(
      eq(subscription.storeSubscriptionId, storeSubscriptionId.value),
    );
    return chain ?? null;
  }

  async listReconcilableByUserId(userId: UserId): Promise<Subscription[]> {
    return this.#readChains(
      eq(subscription.userId, userId.value),
      isNull(subscription.deletedAt),
      inArray(subscription.status, ENTITLED_STORE_STATUSES),
    );
  }

  async existsByUserId(userId: UserId): Promise<boolean> {
    const count = await this.#db.$count(
      subscription,
      and(eq(subscription.userId, userId.value), isNull(subscription.deletedAt)),
    );
    return count > 0;
  }

  async takeOverChains(
    fromUserIds: readonly UserId[],
    toUserId: UserId,
    now: Temporal.Instant,
  ): Promise<number> {
    if (fromUserIds.length === 0) {
      return 0;
    }
    const taken = await this.#db
      .update(subscription)
      .set({ userId: toUserId.value, updatedAt: now })
      .where(
        and(
          inArray(
            subscription.userId,
            fromUserIds.map((id) => id.value),
          ),
          isNull(subscription.deletedAt),
        ),
      )
      .returning({ id: subscription.id });
    return taken.length;
  }

  async save(aggregate: Subscription): Promise<void> {
    await this.saveAll([aggregate]);
  }

  async saveAll(aggregates: readonly Subscription[]): Promise<void> {
    if (aggregates.length === 0) {
      return;
    }
    const excluded = alias(subscription, "excluded");
    await this.#db
      .insert(subscription)
      .values(aggregates.map(toSubscriptionRow))
      .onConflictDoUpdate({
        target: subscription.id,
        // 시작 시각·결제 환경·안내 표시는 바꾸지 않는다
        set: {
          userId: excluded.userId,
          productId: excluded.productId,
          status: excluded.status,
          expiresAt: excluded.expiresAt,
          gracePeriodEndsAt: excluded.gracePeriodEndsAt,
          cancelledAt: excluded.cancelledAt,
          lastProcessedEventId: excluded.lastProcessedEventId,
          nextProductId: excluded.nextProductId,
          periodType: excluded.periodType,
          updatedAt: excluded.updatedAt,
        },
      });
  }

  get #db() {
    return this.#transactionHost.tx;
  }

  async #readChains(...conditions: SQL[]): Promise<Subscription[]> {
    const query = this.#db
      .select()
      .from(subscription)
      .where(and(...conditions))
      .orderBy(asc(subscription.id));
    // 이전 전후에는 같은 체인의 웹훅이 서로 다른 사용자 잠금을 잡으므로 저장할 행도 잠근다
    const rows = await (this.#transactionHost.isTransactionActive()
      ? query.for("no key update")
      : query);
    return rows.map(toSubscription);
  }
}
