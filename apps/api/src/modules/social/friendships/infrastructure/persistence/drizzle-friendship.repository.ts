import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, eq, gte, lte, max, or, sql, type SQL } from "drizzle-orm";

import {
  isUniqueConstraintViolation,
  requireRecord,
} from "#api/platform/database/database-error.util";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { friendship as friendshipTable } from "#api/platform/database/schema/social.schema";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import type { SortOrderShift } from "#api/shared/domain/services/contiguous-sort-order";

import { friendRequestAlreadySent } from "../../application/friendships.errors.js";
import {
  type FriendshipPair,
  FriendshipRepositoryPort,
} from "../../application/ports/friendship.repository.port.js";
import type { FriendshipId } from "../../domain/friendship-id.vo.js";
import type { Friendship } from "../../domain/friendship.aggregate.js";
import { isFollowedBack } from "./accepted-friendship.query-fragment.js";
import { toFriendship, toFriendshipRow } from "./friendship-row.mapper.js";

function between(userId: UserId, targetUserId: UserId) {
  const { followerId, followingId } = friendshipTable;
  return or(
    and(eq(followerId, userId.value), eq(followingId, targetUserId.value)),
    and(eq(followerId, targetUserId.value), eq(followingId, userId.value)),
  );
}

@Injectable()
export class DrizzleFriendshipRepository implements FriendshipRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async getPair(userId: UserId, targetUserId: UserId): Promise<FriendshipPair> {
    const rows = await this.#db.select().from(friendshipTable).where(between(userId, targetUserId));
    const forward = rows.find((row) => row.followerId === userId.value);
    const reverse = rows.find((row) => row.followerId === targetUserId.value);
    return {
      forward: forward == null ? null : toFriendship(forward),
      reverse: reverse == null ? null : toFriendship(reverse),
    };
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
    const [row] = await this.#db
      .select({ id: friendshipTable.id })
      .from(friendshipTable)
      .where(
        and(
          this.#mutualFriendCondition(userId),
          eq(friendshipTable.followingId, targetUserId.value),
        ),
      )
      .limit(1);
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

  async deleteBetween(userId: UserId, targetUserId: UserId): Promise<number> {
    const removed = await this.#db
      .delete(friendshipTable)
      .where(between(userId, targetUserId))
      .returning({ id: friendshipTable.id });
    return removed.length;
  }

  #mutualFriendCondition(userId: UserId): SQL | undefined {
    return and(
      eq(friendshipTable.followerId, userId.value),
      eq(friendshipTable.status, "ACCEPTED"),
      isFollowedBack(friendshipTable, userId),
    );
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
