import { describe, expect, it } from "vitest";

import {
  createRecurringTodoSchema,
  updateTodoSchema,
  updateTodoSchedulesSchema,
} from "../src/contracts/todo/v1/index.js";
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
    ["자정", [{ ...CHANGE, scheduledTime: "00:00" }], true],
    ["초를 붙인 값", [{ ...CHANGE, scheduledTime: "09:00:00" }], false],
    ["한 자리 시각", [{ ...CHANGE, scheduledTime: "9:00" }], false],
    ["앞에 공백이 있는 시각", [{ ...CHANGE, scheduledTime: " 09:00" }], false],
    ["분 범위 밖", [{ ...CHANGE, scheduledTime: "23:60" }], false],
    ["하루의 마지막 분", [{ ...CHANGE, scheduledTime: "23:59" }], true],
    ["없는 시각", [{ ...CHANGE, scheduledTime: "24:00" }], false],
    ["시각을 빠뜨림", [{ todoId: 1, startDate: "2026-12-26", endDate: null }], false],
  ])("%s의 검사 결과를 돌려준다", (_name, items, expected) => {
    // Given
    const input = { items };

    // When
    const result = updateTodoSchedulesSchema.safeParse(input);

    // Then
    expect(result.success).toBe(expected);
  });
});

describe("반복과 부분 수정의 날짜 범위", () => {
  it.each([
    ["2028-01-01", true],
    ["2029-01-01", true],
    ["2029-01-02", false],
    ["2027-12-31", false],
  ])("윤년 첫날부터 %s까지 시작일과 종료일의 차이로 제한을 적용한다", (endDate, allowed) => {
    // Given
    const input = {
      title: "물 주기",
      categoryId: 1,
      startDate: "2028-01-01",
      endDate,
      daysOfWeek: ["MON"],
    };

    // When
    const result = createRecurringTodoSchema.safeParse(input);

    // Then
    expect(result.success).toBe(allowed);
  });

  it("종료일만 수정하면 기존 시작일과의 비교는 서버에 맡긴다", () => {
    // Given
    const request = { endDate: "2028-02-29" };

    // When
    const result = updateTodoSchema.parse(request);

    // Then
    expect(result).toEqual(request);
  });
});
