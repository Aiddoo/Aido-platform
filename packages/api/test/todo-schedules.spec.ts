import { describe, expect, it } from "vitest";

import { updateTodoSchedulesSchema } from "../src/contracts/todo/v1/index.js";
import { TODO_SCHEDULES_LIMITS } from "../src/vocabulary/todo.constants.js";

const CHANGE = { todoId: 1, startDate: "2026-12-26", endDate: null, scheduledTime: null };

function changes(count: number) {
  return Array.from({ length: count }, (_, index) => ({ ...CHANGE, todoId: index + 1 }));
}

describe("updateTodoSchedulesSchema", () => {
  it.each([
    ["빈 묶음", [], false],
    ["가장 큰 묶음", changes(TODO_SCHEDULES_LIMITS.MAX_TODOS), true],
    ["하나 넘은 묶음", changes(TODO_SCHEDULES_LIMITS.MAX_TODOS + 1), false],
    ["같은 할 일이 두 번", [CHANGE, CHANGE], false],
    ["종료일이 시작일과 같은 날", [{ ...CHANGE, endDate: "2026-12-26" }], true],
    ["종료일이 시작일 하루 전", [{ ...CHANGE, endDate: "2026-12-25" }], false],
    ["해를 넘기는 기간", [{ ...CHANGE, endDate: "2027-01-01" }], true],
    ["없는 날짜", [{ ...CHANGE, startDate: "2027-02-29" }], false],
    ["하루의 마지막 분", [{ ...CHANGE, scheduledTime: "23:59" }], true],
    ["없는 시각", [{ ...CHANGE, scheduledTime: "24:00" }], false],
    ["시각을 빠뜨림", [{ todoId: 1, startDate: "2026-12-26", endDate: null }], false],
  ])("%s의 검사 결과를 돌려준다", (_name, items, expected) => {
    // When
    const result = updateTodoSchedulesSchema.safeParse({ items });

    // Then
    expect(result.success).toBe(expected);
  });
});
