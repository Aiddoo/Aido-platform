import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoId } from "../../domain/todo-id.vo.js";
import type { TodoSearchTerm } from "../../domain/todo-search-term.vo.js";

export interface TodoSearchQuery {
  readonly userId: UserId;
  readonly term: TodoSearchTerm;
  // 반복에서 보여 줄 회차를 고르는 기준 날짜다
  readonly today: Temporal.PlainDate;
  readonly cursor?: number;
  readonly limit: number;
}

export abstract class TodoSearchReaderPort {
  /**
   * 제목에 검색어가 든 본인 할 일의 id. id 내림차순이고 cursor보다 작은 것부터 limit개다.
   * 반복 하나는 today 이후 가장 가까운 회차 하나로, 없으면 가장 최근 회차 하나로 줄인다.
   */
  abstract search(query: TodoSearchQuery): Promise<TodoId[]>;
}
