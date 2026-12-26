import type { TodoSearchSort } from "@aido/api/vocabulary";

import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoId } from "../../domain/todo-id.vo.js";
import type { TodoSearchTerm } from "../../domain/todo-search-term.vo.js";

export interface TodoSearchQuery {
  readonly userId: UserId;
  readonly term: TodoSearchTerm;
  // 반복에서 보여 줄 회차를 고르는 기준 날짜다
  readonly today: Temporal.PlainDate;
  readonly sort: TodoSearchSort;
  // 앞 쪽의 마지막 할 일이다. 같은 sort로 이어 읽어야 한다
  readonly cursor?: number;
  readonly limit: number;
}

export abstract class TodoSearchReaderPort {
  /**
   * 제목에 검색어가 든 본인 할 일의 id. sort 순서로 cursor 뒤부터 limit개다.
   * - LATEST: id 내림차순
   * - SCHEDULED_DATE: 시작일 내림차순, 같은 날은 id 내림차순. cursor가 지워졌거나 남의 할 일이면 빈 목록이다
   * 반복 하나는 today 이후 가장 가까운 회차 하나로, 없으면 가장 최근 회차 하나로 줄인다.
   */
  abstract search(query: TodoSearchQuery): Promise<TodoId[]>;
}
