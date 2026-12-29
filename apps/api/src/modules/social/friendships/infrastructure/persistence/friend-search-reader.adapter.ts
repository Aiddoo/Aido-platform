import { Injectable } from "@nestjs/common";
import { keyBy } from "es-toolkit";

import type { UserExclusionCondition } from "#api/modules/identity/users/identity-users-persistence.public";
import {
  type UserSearchCriteria,
  type UserSearchMatchReadModel,
  UserSearchReaderPort,
} from "#api/modules/identity/users/identity-users.public";
import { hasNoBlockWith } from "#api/modules/social/user-blocks/social-user-blocks-persistence.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { FriendSearchReaderPort } from "../../application/ports/friend-search.reader.port.js";
import { FriendReaderPort } from "../../application/ports/friend.reader.port.js";
import type {
  UserSearchFirstPageReadModel,
  UserSearchResultReadModel,
} from "../../application/read-models/user-search-result.read-model.js";
import type { UserSearchPosition } from "../../domain/user-search-cursor.vo.js";
import type { UserSearchTerm } from "../../domain/user-search-term.vo.js";

// identity가 이름·Aido ID로 고르고, 본인과 어느 쪽이든 차단한 사람은 검색 SQL에서 빼며(차단은 NOT EXISTS 조건) 관계 표시는 친구 관계로 채운다
@Injectable()
export class FriendSearchReaderAdapter implements FriendSearchReaderPort {
  readonly #userSearchReader: UserSearchReaderPort<UserExclusionCondition>;
  readonly #friendReader: FriendReaderPort;

  constructor(
    userSearchReader: UserSearchReaderPort<UserExclusionCondition>,
    friendReader: FriendReaderPort,
  ) {
    this.#userSearchReader = userSearchReader;
    this.#friendReader = friendReader;
  }

  async searchFirstPage(params: {
    readonly viewerId: UserId;
    readonly term: UserSearchTerm;
    readonly limit: number;
  }): Promise<UserSearchFirstPageReadModel> {
    const { viewerId, term, limit } = params;
    const { matches, totalCount } = await this.#userSearchReader.searchFirstPage({
      criteria: this.#criteriaFor(viewerId, term),
      limit,
    });
    return { results: await this.#withRelations(viewerId, matches), totalCount };
  }

  async searchUsers(params: {
    readonly viewerId: UserId;
    readonly term: UserSearchTerm;
    readonly after: UserSearchPosition;
    readonly limit: number;
  }): Promise<UserSearchResultReadModel[]> {
    const { viewerId, term, after, limit } = params;
    const matches = await this.#userSearchReader.searchActiveUsers({
      criteria: this.#criteriaFor(viewerId, term),
      after: { rank: after.rank, userId: UserId.reconstitute(after.id) },
      limit,
    });
    return this.#withRelations(viewerId, matches);
  }

  countUsers(params: {
    readonly viewerId: UserId;
    readonly term: UserSearchTerm;
  }): Promise<number> {
    return this.#userSearchReader.countActiveUsers(this.#criteriaFor(params.viewerId, params.term));
  }

  async #withRelations(
    viewerId: UserId,
    matches: readonly UserSearchMatchReadModel[],
  ): Promise<UserSearchResultReadModel[]> {
    const relations = keyBy(
      await this.#friendReader.listRelationsWith(
        viewerId,
        matches.map((match) => match.user.userId),
      ),
      (relation) => relation.userId,
    );
    return matches.map((match) => {
      const relation = relations[match.user.userId.value];
      return {
        user: {
          id: match.user.userId.value,
          userTag: match.user.userTag,
          name: match.user.name,
          profileImage: match.user.profileImage,
        },
        isFollowing: relation?.isFollowing ?? false,
        isFollower: relation?.isFollower ?? false,
        isFriend: relation?.isFriend ?? false,
        isRequestPending: relation?.isRequestPending ?? false,
        rank: match.rank,
      };
    });
  }

  #criteriaFor(viewerId: UserId, term: UserSearchTerm): UserSearchCriteria<UserExclusionCondition> {
    return {
      tag: term.upperTag,
      name: term.value,
      searcherId: viewerId,
      exclusion: (userIdColumn) => hasNoBlockWith(userIdColumn, viewerId.value),
    };
  }
}
