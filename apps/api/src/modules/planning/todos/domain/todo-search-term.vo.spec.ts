import { ErrorCode } from "@aido/api/errors";
import { TODO_SEARCH_LIMITS } from "@aido/api/vocabulary";

import { TodoSearchTerm } from "./todo-search-term.vo.js";

describe("TodoSearchTerm", () => {
  it("앞뒤 공백을 떼고 가운데 공백과 와일드카드 문자는 그대로 둔다", () => {
    // Given
    const input = "  장 보기 100%_  ";

    // When
    const term = TodoSearchTerm.create(input);

    // Then
    expect(term.value).toBe("장 보기 100%_");
  });

  it("공백을 뗀 뒤 상한 길이까지 받는다", () => {
    // Given
    const longest = "가".repeat(TODO_SEARCH_LIMITS.TERM_MAX_LENGTH);

    // When
    const term = TodoSearchTerm.create(` ${longest} `);

    // Then
    expect(term.value).toBe(longest);
  });

  it.each([
    ["빈 글", ""],
    ["공백뿐인 글", "   "],
    ["상한보다 긴 글", "가".repeat(TODO_SEARCH_LIMITS.TERM_MAX_LENGTH + 1)],
    ["NUL이 든 글", "장\0보기"],
  ])("%s은 SYS_0002이고 오류에 검색어를 싣지 않는다", (_name, input) => {
    // When
    const create = () => TodoSearchTerm.create(input);

    // Then
    expect(create).toThrow(
      expect.objectContaining({
        errorCode: ErrorCode.SYS_0002,
        details: {
          field: "q",
          termLength: input.trim().length,
          max: TODO_SEARCH_LIMITS.TERM_MAX_LENGTH,
        },
      }),
    );
  });
});
