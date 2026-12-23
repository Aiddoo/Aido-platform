import type { TodoCategoryId } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoSeriesId } from "../../../todo-series/domain/todo-series-id.vo.js";
import type { TodoId } from "../../domain/todo-id.vo.js";
import type { TodaySummaryTodoReadModel } from "../read-models/today-summary-todo.read-model.js";
import type { FriendTodoReadModel, TodoReadModel } from "../read-models/todo.read-model.js";

export interface ListTodosParams {
  readonly userId: UserId;
  readonly cursor?: number;
  readonly size: number;
  readonly completed?: boolean;
  readonly categoryId?: TodoCategoryId;
  readonly startDate?: Temporal.PlainDate;
  readonly endDate?: Temporal.PlainDate;
}

export interface ListFriendTodosParams {
  readonly friendUserId: UserId;
  readonly cursor?: number;
  readonly size: number;
  readonly startDate?: Temporal.PlainDate;
  readonly endDate?: Temporal.PlainDate;
}

/**
 * Todo 읽기 리포지토리 포트 (조회 측)
 *
 * 쿼리 핸들러와 "쓰기 후 응답 조회"가 사용합니다. 애그리게잇을 거치지 않고
 * 응답 계약(`@aido/api`의 Todo) read model을 직접 반환합니다(성능·계층 분리).
 */
export abstract class TodoReadRepositoryPort {
  abstract findByIdAndUserId(id: TodoId, userId: UserId): Promise<TodoReadModel | null>;

  /** 할 일들의 소유자(중복 없이). 목록 캐시 키가 소유자 기준이라 이 한 컬럼이면 충분하다. 없는 할 일은 빠진다 */
  abstract listOwnerIds(ids: readonly TodoId[]): Promise<string[]>;

  /** 반복 할 일의 회차 전체 (sortOrder asc — 생성 순서와 동일) */
  abstract listBySeriesId(userId: UserId, seriesId: TodoSeriesId): Promise<TodoReadModel[]>;

  /** 넘긴 id 순서 그대로다. 없거나 남의 할 일은 빠진다 */
  abstract listInIdOrder(userId: UserId, ids: readonly TodoId[]): Promise<TodoReadModel[]>;

  abstract listByUserId(params: ListTodosParams): Promise<TodoReadModel[]>;

  abstract listPublicTodosByUserId(params: ListFriendTodosParams): Promise<FriendTodoReadModel[]>;

  /** 카테고리 한도에 세는 수: 반복 아닌 미완료 + 진행 중 규칙 1개당 1 */
  abstract countCategoryUsage(userId: UserId, categoryId: TodoCategoryId): Promise<number>;

  /** 완료한 할 일 수. limit에서 세기를 멈춰 min(실제 수, limit)이다 */
  abstract countCompletedByUser(userId: UserId, limit: number): Promise<number>;

  abstract existsByUserId(userId: UserId): Promise<boolean>;

  abstract existsCompletedByUserId(userId: UserId): Promise<boolean>;

  abstract getTodayTodoStats(
    userId: UserId,
    today: Temporal.PlainDate,
  ): Promise<{ total: number; completed: number }>;

  /**
   * 오늘 할 일 상위 목록 (홈 위젯용) — 미완료 우선, 이후 카테고리/정렬 순.
   * 단일 쿼리 + 필요한 컬럼만 조회한다 (전체 read model 대비 경량).
   */
  abstract listTodayTopTodos(
    userId: UserId,
    today: Temporal.PlainDate,
    limit: number,
  ): Promise<TodaySummaryTodoReadModel[]>;
}
