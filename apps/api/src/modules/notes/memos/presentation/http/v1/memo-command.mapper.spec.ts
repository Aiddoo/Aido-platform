import { ErrorCode } from "@aido/api/errors";

import { toConvertedTodoDrafts } from "./memo-command.mapper.js";
import { ConvertMemoToTodosDto } from "./memo.dto.js";

describe("toConvertedTodoDrafts", () => {
  it("같은 메모에서 두 반복 형식을 함께 보낸 줄은 repeat의 요일과 한도를 따른다", () => {
    // Given
    const recurring = {
      title: "운동",
      categoryId: 1,
      startDate: "2026-05-18",
      isRecurring: true,
      recurrence: { daysOfWeek: ["MON"], endDate: "2026-05-31" },
    };
    const repeat = {
      frequency: "WEEKLY",
      interval: 1,
      weekdays: ["TUE"],
      end: { type: "UNTIL", date: "2026-05-31" },
    };
    const request = ConvertMemoToTodosDto.parse({
      todos: [recurring, { ...recurring, repeat }],
    });

    // When
    const drafts = toConvertedTodoDrafts(request);

    // Then
    expect(drafts).toMatchObject([
      {
        repeat: { weekdays: ["MON"] },
        seriesLimit: { limit: 300, errorCode: ErrorCode.TODO_0813 },
      },
      {
        repeat,
        seriesLimit: { limit: 30, errorCode: ErrorCode.TODO_0842 },
      },
    ]);
  });
});
