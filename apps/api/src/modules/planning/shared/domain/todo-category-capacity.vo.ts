import { TODO_LIMITS } from "@aido/api/vocabulary";

import { ValueObject } from "#api/shared/domain/model/value-object";

// 한도가 낮아져 사용량이 한도를 넘더라도 남은 자리는 음수가 되지 않는다.
export class TodoCategoryCapacity extends ValueObject<number> {
  static create(
    activeCount: number,
    limit: number = TODO_LIMITS.MAX_PER_CATEGORY,
  ): TodoCategoryCapacity {
    return new TodoCategoryCapacity(Math.max(0, limit - activeCount));
  }

  isFull(): boolean {
    return this.value === 0;
  }
}
