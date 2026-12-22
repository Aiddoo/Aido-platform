import type { ReorderPosition } from "@aido/api/vocabulary";

/** 0부터 빈틈없는 정수 순서에서 하나를 옮길 때 사이 항목을 미는 구간. toSortOrder가 null이면 끝까지다 */
export interface SortOrderShift {
  readonly fromSortOrder: number;
  readonly toSortOrder: number | null;
  readonly delta: 1 | -1;
}

export interface SortOrderMovePlan {
  readonly sortOrder: number;
  readonly shift: SortOrderShift;
}

export function planMoveRelativeTo(params: {
  readonly currentSortOrder: number;
  readonly targetSortOrder: number;
  readonly position: ReorderPosition;
}): SortOrderMovePlan {
  const { currentSortOrder, targetSortOrder, position } = params;
  const desiredSortOrder = position === "before" ? targetSortOrder : targetSortOrder + 1;
  const isMovingDown = currentSortOrder < desiredSortOrder;

  if (isMovingDown) {
    return {
      sortOrder: desiredSortOrder - 1,
      shift: { fromSortOrder: currentSortOrder + 1, toSortOrder: desiredSortOrder - 1, delta: -1 },
    };
  }
  return {
    sortOrder: desiredSortOrder,
    shift: { fromSortOrder: desiredSortOrder, toSortOrder: currentSortOrder - 1, delta: 1 },
  };
}

export function planMoveToEdge(params: {
  readonly currentSortOrder: number;
  readonly position: ReorderPosition;
  readonly maxSortOrder: number;
}): SortOrderMovePlan {
  const { currentSortOrder, position, maxSortOrder } = params;
  if (position === "before") {
    return {
      sortOrder: 0,
      shift: { fromSortOrder: 0, toSortOrder: currentSortOrder - 1, delta: 1 },
    };
  }
  return {
    sortOrder: maxSortOrder,
    shift: { fromSortOrder: currentSortOrder + 1, toSortOrder: null, delta: -1 },
  };
}
