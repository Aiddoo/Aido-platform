import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, eq, gt, inArray, sum } from "drizzle-orm";

import { storeEntitlementWindows } from "#api/modules/billing/subscriptions/billing-subscriptions-persistence.public";
import { userAccessSubjects } from "#api/modules/identity/users/identity-users-persistence.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { featureGrant } from "#api/platform/database/schema/index";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { instantToDate } from "#api/shared/domain/time/instant";

import type { AccessState } from "../../../shared/domain/entitlement.domain-service.js";
import { resolvePaidAccessDeadline } from "../../../shared/domain/paid-access.domain-service.js";
import type { AccessStateReaderPort } from "../../application/ports/access-state.reader.port.js";
import type { AccessSnapshotReadModel } from "../../application/read-models/access-snapshot.read-model.js";
import { premiumAccessCondition } from "./premium-access-conditions.query-fragment.js";

function accessProjection(filter: { readonly activeOnly: boolean }) {
  const subject = userAccessSubjects(filter);
  const store = storeEntitlementWindows();
  return {
    subject,
    store,
    columns: {
      role: subject.role,
      subscriptionStatus: subject.subscriptionStatus,
      subscriptionExpiresAt: subject.subscriptionExpiresAt,
      store: {
        status: store.status,
        expiresAt: store.expiresAt,
        gracePeriodEndsAt: store.gracePeriodEndsAt,
      },
    },
  };
}

/** 권한 판단 조회는 호출자의 CLS 트랜잭션에 참여한다. */
@Injectable()
export class DrizzleAccessStateReader implements AccessStateReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async readSnapshot(
    userId: UserId,
    filter: { readonly activeOnly: boolean },
  ): Promise<AccessSnapshotReadModel> {
    const { subject, store, columns } = accessProjection(filter);
    // 구독 행 수만큼 지급량을 더하지 않도록 먼저 집계한다. 양수만 지급으로 인정한다.
    const grants = this.#db
      .select({
        userId: featureGrant.userId,
        feature: featureGrant.resource,
        quantity: sum(featureGrant.quantity).mapWith(Number).as("granted_quantity"),
      })
      .from(featureGrant)
      .where(and(eq(featureGrant.userId, userId.value), gt(featureGrant.quantity, 0)))
      .groupBy(featureGrant.userId, featureGrant.resource)
      .as("grant_totals");

    const rows = await this.#db
      .select({ ...columns, feature: grants.feature, quantity: grants.quantity })
      .from(subject)
      .leftJoin(store, eq(store.userId, subject.id))
      .leftJoin(grants, eq(grants.userId, subject.id))
      .where(eq(subject.id, userId.value));

    return {
      state: toAccessState(rows),
      grants: Object.fromEntries(
        rows.flatMap(({ feature, quantity }) =>
          feature == null || quantity == null ? [] : [[feature, quantity] as const],
        ),
      ),
    };
  }

  async listDormancyExemptUserIds(
    userIds: readonly UserId[],
    at: Temporal.Instant,
  ): Promise<ReadonlySet<string>> {
    if (userIds.length === 0) {
      return new Set();
    }
    const subject = userAccessSubjects({ activeOnly: true });
    const rows = await this.#db
      .select({ id: subject.id })
      .from(subject)
      .where(
        and(
          inArray(
            subject.id,
            userIds.map((userId) => userId.value),
          ),
          premiumAccessCondition(subject, instantToDate(at)),
        ),
      );
    return new Set(rows.map(({ id }) => id));
  }

  async findAccessState(userId: UserId): Promise<AccessState | null> {
    const { subject, store, columns } = accessProjection({ activeOnly: false });
    const rows = await this.#db
      .select(columns)
      .from(subject)
      .leftJoin(store, eq(store.userId, subject.id))
      .where(eq(subject.id, userId.value));
    return toAccessState(rows);
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}

interface AccessStateRow {
  readonly role: AccessState["role"];
  readonly subscriptionStatus: AccessState["subscriptionStatus"];
  readonly subscriptionExpiresAt: Temporal.Instant | null;
  readonly store: {
    readonly status: string;
    readonly expiresAt: Temporal.Instant;
    readonly gracePeriodEndsAt: Temporal.Instant | null;
  } | null;
}

// 사용자 행마다 옮겨 가지 않은 구독 행이 하나씩 붙는다. 구독이 없으면 store가 null인 한 행이다
function toAccessState(rows: readonly AccessStateRow[]): AccessState | null {
  const [first] = rows;
  if (first == null) {
    return null;
  }
  return {
    role: first.role,
    subscriptionStatus: first.subscriptionStatus,
    accessDeadline: resolvePaidAccessDeadline({
      subscriptionExpiresAt: first.subscriptionExpiresAt,
      storeEntitlements: rows.flatMap((row) => (row.store == null ? [] : [row.store])),
    }),
  };
}
