import { and, eq, exists, inArray, or, type SQL } from "drizzle-orm";
import { alias, type AnyPgColumn, QueryBuilder } from "drizzle-orm/pg-core";

import { friendship } from "#api/platform/database/schema/index";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export function isFollowedBack(table: { readonly followingId: AnyPgColumn }, userId: UserId): SQL {
  const reverse = alias(friendship, "reverse");
  return exists(
    new QueryBuilder()
      .select({ id: reverse.id })
      .from(reverse)
      .where(
        and(
          eq(reverse.followerId, table.followingId),
          eq(reverse.followingId, userId.value),
          eq(reverse.status, "ACCEPTED"),
        ),
      ),
  );
}

// 할 일 상세는 한쪽 수락도 허용하므로 이 하위 질의는 역방향을 요구하지 않는다
export function acceptedFriendshipsOf(personIds: readonly string[]) {
  return new QueryBuilder()
    .select({ followerId: friendship.followerId, followingId: friendship.followingId })
    .from(friendship)
    .where(
      and(
        eq(friendship.status, "ACCEPTED"),
        or(
          inArray(friendship.followerId, [...personIds]),
          inArray(friendship.followingId, [...personIds]),
        ),
      ),
    )
    .as("accepted_friendships");
}
