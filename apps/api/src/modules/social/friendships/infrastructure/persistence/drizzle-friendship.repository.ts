import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, eq, exists, gte, lte, max, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  isUniqueConstraintViolation,
  requireRecord,
} from "#api/platform/database/database-error.util";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { friendship as friendshipTable } from "#api/platform/database/schema/social.schema";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import type { SortOrderShift } from "#api/shared/domain/services/contiguous-sort-order";

import { friendRequestAlreadySent } from "../../application/friendships.errors.js";
import { FriendshipRepositoryPort } from "../../application/ports/friendship.repository.port.js";
import type { FriendshipId } from "../../domain/friendship-id.vo.js";
import type { Friendship } from "../../domain/friendship.aggregate.js";
import { toFriendship, toFriendshipRow } from "./friendship-row.mapper.js";

@Injectable()
export class DrizzleFriendshipRepository implements FriendshipRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async findByFollowerAndFollowing(
    followerId: UserId,
    followingId: UserId,
  ): Promise<Friendship | null> {
    const row = await this.#db.query.friendship.findFirst({
      where: { followerId: followerId.value, followingId: followingId.value },
    });
    return row == null ? null : toFriendship(row);
  }

  async findAcceptedByIdAndFollowerId(
    friendshipId: FriendshipId,
    followerId: UserId,
  ): Promise<Friendship | null> {
    const row = await this.#db.query.friendship.findFirst({
      where: { id: friendshipId.value, followerId: followerId.value, status: "ACCEPTED" },
    });
    return row == null ? null : toFriendship(row);
  }

  async findMaxFriendSortOrder(followerId: UserId): Promise<number | null> {
    const [result] = await this.#db
      .select({ maxSortOrder: max(friendshipTable.sortOrder) })
      .from(friendshipTable)
      .where(
        and(
          eq(friendshipTable.followerId, followerId.value),
          eq(friendshipTable.status, "ACCEPTED"),
        ),
      );
    return result?.maxSortOrder ?? null;
  }

  countMutualFriends(userId: UserId): Promise<number> {
    return this.#db.$count(friendshipTable, this.#mutualFriendCondition(userId));
  }

  async existsMutualFriendship(userId: UserId, targetUserId: UserId): Promise<boolean> {
    const row = await this.#db.query.friendship.findFirst({
      columns: { id: true },
      where: {
        followerId: userId.value,
        followingId: targetUserId.value,
        status: "ACCEPTED",
        following: { following: { followingId: userId.value, status: "ACCEPTED" } },
      },
    });
    return row != null;
  }

  async listMutualFriendIds(userId: UserId): Promise<UserId[]> {
    const rows = await this.#db
      .select({ followingId: friendshipTable.followingId })
      .from(friendshipTable)
      .where(this.#mutualFriendCondition(userId));
    return rows.map((row) => UserId.reconstitute(row.followingId));
  }

  async shiftFriendSortOrders(
    followerId: UserId,
    shift: SortOrderShift,
    now: Temporal.Instant,
  ): Promise<void> {
    await this.#db
      .update(friendshipTable)
      .set({ sortOrder: sql`${friendshipTable.sortOrder} + ${shift.delta}`, updatedAt: now })
      .where(
        and(
          eq(friendshipTable.followerId, followerId.value),
          eq(friendshipTable.status, "ACCEPTED"),
          gte(friendshipTable.sortOrder, shift.fromSortOrder),
          shift.toSortOrder == null ? undefined : lte(friendshipTable.sortOrder, shift.toSortOrder),
        ),
      );
  }

  async save(friendship: Friendship): Promise<void> {
    const row = toFriendshipRow(friendship);
    try {
      await this.#db
        .insert(friendshipTable)
        .values(row)
        .onConflictDoUpdate({
          target: friendshipTable.id,
          set: { status: row.status, sortOrder: row.sortOrder, updatedAt: row.updatedAt },
        });
    } catch (error) {
      // 같은 두 사람·방향 unique(Follow_followerId_followingId_key)는 이미 보낸 요청이다
      if (isUniqueConstraintViolation(error)) {
        throw friendRequestAlreadySent(friendship.followingId);
      }
      throw error;
    }
  }

  async delete(friendship: Friendship): Promise<void> {
    const [deleted] = await this.#db
      .delete(friendshipTable)
      .where(eq(friendshipTable.id, friendship.id.value))
      .returning({ id: friendshipTable.id });
    requireRecord(deleted);
  }

  #mutualFriendCondition(userId: UserId): SQL | undefined {
    const reverse = alias(friendshipTable, "reverse");
    return and(
      eq(friendshipTable.followerId, userId.value),
      eq(friendshipTable.status, "ACCEPTED"),
      exists(
        this.#db
          .select({ one: sql`1` })
          .from(reverse)
          .where(
            and(
              eq(reverse.followerId, friendshipTable.followingId),
              eq(reverse.followingId, userId.value),
              eq(reverse.status, "ACCEPTED"),
            ),
          ),
      ),
    );
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
