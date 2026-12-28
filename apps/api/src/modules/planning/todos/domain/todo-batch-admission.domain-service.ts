import type { DomainException } from "#api/shared/domain/exceptions/domain.exception";

import { TodoCategoryCapacity } from "../../shared/domain/todo-category-capacity.vo.js";
import type { TodoCategoryId } from "../../todo-categories/domain/todo-category-id.vo.js";

type TodoBatchAdmissionRejection =
  | { readonly reason: "CATEGORY_MISSING" }
  // activeCount는 저장된 할 일에 앞선 초안까지 더한 수다
  | { readonly reason: "CAPACITY"; readonly activeCount: number };

export type TodoBatchRejection =
  | TodoBatchAdmissionRejection
  | { readonly reason: "INVALID"; readonly error: DomainException | RangeError };

export type TodoBatchAdmission<TEntry> =
  | { readonly kind: "admitted"; readonly entry: TEntry }
  | {
      readonly kind: "rejected";
      readonly entry: TEntry;
      readonly rejection: TodoBatchAdmissionRejection;
    };

export interface TodoBatchAdmissionInput<TEntry extends { readonly categoryId: TodoCategoryId }> {
  // 앞선 초안부터 자리를 준다. 호출자가 가까운 날짜부터 넘기면 먼 일정이 먼저 빠진다
  readonly entries: readonly TEntry[];
  readonly ownedCategoryIds: ReadonlySet<number>;
  readonly usageByCategory: ReadonlyMap<number, number>;
  readonly limitPerCategory: number;
}

export function admitTodoBatch<TEntry extends { readonly categoryId: TodoCategoryId }>(
  input: TodoBatchAdmissionInput<TEntry>,
): TodoBatchAdmission<TEntry>[] {
  const admittedByCategory = new Map<number, number>();
  return input.entries.map((entry): TodoBatchAdmission<TEntry> => {
    const categoryId = entry.categoryId.value;
    if (!input.ownedCategoryIds.has(categoryId)) {
      return { kind: "rejected", entry, rejection: { reason: "CATEGORY_MISSING" } };
    }
    const admitted = admittedByCategory.get(categoryId) ?? 0;
    const activeCount = (input.usageByCategory.get(categoryId) ?? 0) + admitted;
    if (TodoCategoryCapacity.create(activeCount, input.limitPerCategory).isFull()) {
      return { kind: "rejected", entry, rejection: { reason: "CAPACITY", activeCount } };
    }
    admittedByCategory.set(categoryId, admitted + 1);
    return { kind: "admitted", entry };
  });
}
