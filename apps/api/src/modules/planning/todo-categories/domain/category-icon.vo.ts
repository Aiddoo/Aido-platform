import { TODO_CATEGORY_ICONS, type TodoCategoryIcon } from "@aido/api/vocabulary";

import { ValueObject } from "#api/shared/domain/model/value-object";

import { invalidCategoryIcon } from "./todo-categories.errors.js";

// 그림을 고르지 않은 카테고리는 이 VO가 아니라 null이다
export class CategoryIcon extends ValueObject<TodoCategoryIcon> {
  static create(raw: string): CategoryIcon {
    const icon = TODO_CATEGORY_ICONS.find((candidate) => candidate === raw);
    if (icon == null) {
      throw invalidCategoryIcon();
    }
    return new CategoryIcon(icon);
  }

  static reconstitute(raw: TodoCategoryIcon): CategoryIcon {
    return new CategoryIcon(raw);
  }
}
