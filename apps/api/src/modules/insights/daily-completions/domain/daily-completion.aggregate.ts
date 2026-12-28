import { sortBy, sumBy, uniq } from "es-toolkit";

import type { TodoCategoryId } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { AggregateRoot } from "#api/shared/domain/model/aggregate-root";

import { TodoCompletionCount } from "../../shared/domain/todo-completion-count.vo.js";

/** 하루에 한 카테고리의 할 일 수와 그중 끝낸 수 */
export interface CategoryCompletion {
  readonly categoryId: TodoCategoryId;
  readonly color: string;
  readonly totalTodos: number;
  readonly completedTodos: number;
}

export interface CategoryCompletionPrimitives extends Omit<CategoryCompletion, "categoryId"> {
  readonly categoryId: number;
}

export interface DailyCompletionPrimitives {
  readonly userId: string;
  readonly date: Temporal.PlainDate;
  readonly totalTodos: number;
  readonly completedTodos: number;
  readonly categoryColors: readonly string[];
  readonly categoryBreakdown: readonly CategoryCompletionPrimitives[];
}

interface CountedCategory {
  readonly categoryId: TodoCategoryId;
  readonly color: string;
  readonly todoCount: TodoCompletionCount;
}

interface CreateDailyCompletionParams {
  readonly userId: UserId;
  readonly date: Temporal.PlainDate;
  readonly categoryBreakdown: readonly CategoryCompletion[];
}

interface DailyCompletionProps {
  readonly userId: UserId;
  readonly date: Temporal.PlainDate;
  readonly todoCount: TodoCompletionCount;
  readonly categoryBreakdown: readonly CountedCategory[];
}

// 저장하지 않는다. 조회마다 planning 할 일 묶음을 세어 할 일이 있는 날만 만든다
export class DailyCompletion extends AggregateRoot<null, DailyCompletionProps> {
  static create(params: CreateDailyCompletionParams): DailyCompletion {
    const categories = params.categoryBreakdown.map(
      ({ categoryId, color, totalTodos, completedTodos }) => ({
        categoryId,
        color,
        todoCount: TodoCompletionCount.create(totalTodos, completedTodos),
      }),
    );
    return new DailyCompletion(null, {
      userId: params.userId,
      date: params.date,
      todoCount: TodoCompletionCount.create(
        sumBy(categories, (category) => category.todoCount.total),
        sumBy(categories, (category) => category.todoCount.completed),
      ),
      categoryBreakdown: sortBy(categories, [(category) => category.categoryId.value]),
    });
  }

  get completionRate(): number {
    return this.props.todoCount.rate;
  }

  /** 할 일이 하나 이상이고 모두 끝낸 날(달력의 물고기) */
  isComplete(): boolean {
    return this.props.todoCount.isAllCompleted();
  }

  toPrimitives(): DailyCompletionPrimitives {
    return {
      userId: this.props.userId.value,
      date: this.props.date,
      totalTodos: this.props.todoCount.total,
      completedTodos: this.props.todoCount.completed,
      // 앱의 정렬(uniq 후 문자열 오름차순)과 같은 순서로 내려준다
      categoryColors: uniq(
        this.props.categoryBreakdown.map((category) => category.color),
      ).toSorted(),
      categoryBreakdown: this.props.categoryBreakdown.map(({ categoryId, color, todoCount }) => ({
        categoryId: categoryId.value,
        color,
        totalTodos: todoCount.total,
        completedTodos: todoCount.completed,
      })),
    };
  }
}
