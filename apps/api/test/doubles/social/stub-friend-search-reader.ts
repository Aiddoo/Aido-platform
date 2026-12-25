import { FriendSearchReaderPort } from "#api/modules/social/friendships/application/ports/friend-search.reader.port";
import type {
  UserSearchFirstPageReadModel,
  UserSearchResultReadModel,
} from "#api/modules/social/friendships/application/read-models/user-search-result.read-model";
import type { UserSearchPosition } from "#api/modules/social/friendships/domain/user-search-cursor.vo";
import type { UserSearchTerm } from "#api/modules/social/friendships/domain/user-search-term.vo";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export interface RecordedFriendSearch {
  readonly viewerId: string;
  readonly term: string;
  readonly upperTag: string;
  readonly after: UserSearchPosition | null;
  readonly limit: number;
}

// 검색 순위 SQL은 integration이 지키고, 여기서는 정해 둔 결과를 주며 받은 조건을 남긴다
export class StubFriendSearchReader extends FriendSearchReaderPort {
  readonly searches: RecordedFriendSearch[] = [];
  countCalls = 0;
  readonly #results: readonly UserSearchResultReadModel[];
  readonly #totalCount: number;

  constructor(results: readonly UserSearchResultReadModel[] = [], totalCount = results.length) {
    super();
    this.#results = results;
    this.#totalCount = totalCount;
  }

  async searchFirstPage(params: {
    readonly viewerId: UserId;
    readonly term: UserSearchTerm;
    readonly limit: number;
  }): Promise<UserSearchFirstPageReadModel> {
    return {
      results: this.#search({ ...params, after: null }),
      totalCount: this.#totalCount,
    };
  }

  async searchUsers(params: {
    readonly viewerId: UserId;
    readonly term: UserSearchTerm;
    readonly after: UserSearchPosition;
    readonly limit: number;
  }): Promise<UserSearchResultReadModel[]> {
    return this.#search(params);
  }

  async countUsers(): Promise<number> {
    this.countCalls += 1;
    return this.#totalCount;
  }

  #search(params: {
    readonly viewerId: UserId;
    readonly term: UserSearchTerm;
    readonly after: UserSearchPosition | null;
    readonly limit: number;
  }): UserSearchResultReadModel[] {
    this.searches.push({
      viewerId: params.viewerId.value,
      term: params.term.value,
      upperTag: params.term.upperTag,
      after: params.after,
      limit: params.limit,
    });
    return this.#results.slice(0, params.limit);
  }
}
