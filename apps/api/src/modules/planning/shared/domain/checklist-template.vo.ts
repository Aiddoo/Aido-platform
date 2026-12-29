import { TODO_ITEM_LIMITS } from "@aido/api/vocabulary";

import { ValueObject } from "#api/shared/domain/model/value-object";

import { checklistLimitReached } from "./planning.errors.js";
import { TodoTitle } from "./todo-title.vo.js";

export interface ChecklistTemplateItem {
  readonly title: string;
}

function copyItems(items: readonly ChecklistTemplateItem[]): ChecklistTemplateItem[] {
  return items.map((item) => ({ ...item }));
}

export class ChecklistTemplate extends ValueObject<readonly ChecklistTemplateItem[]> {
  static create(items: readonly ChecklistTemplateItem[]): ChecklistTemplate {
    if (items.length > TODO_ITEM_LIMITS.MAX_PER_TODO) {
      throw checklistLimitReached(items.length);
    }
    const entries = items.map(({ title }) => ({
      title: TodoTitle.create(title).value,
    }));
    return new ChecklistTemplate(entries);
  }

  static reconstitute(items: readonly ChecklistTemplateItem[]): ChecklistTemplate {
    return new ChecklistTemplate(copyItems(items));
  }

  toPrimitives(): ChecklistTemplateItem[] {
    return copyItems(this.value);
  }
}
