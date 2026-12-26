import { ErrorCode } from "@aido/api/errors";
import { TODO_CATEGORY_ICONS } from "@aido/api/vocabulary";

import { CategoryIcon } from "./category-icon.vo.js";

describe("CategoryIcon", () => {
  it.each(TODO_CATEGORY_ICONS)("고를 수 있는 그림 %s을 받는다", (key) => {
    // When
    const icon = CategoryIcon.create(key);

    // Then
    expect(icon.value).toBe(key);
  });

  it.each(["dog", "PAW", " paw", ""])("목록에 없는 그림 '%s'은 거절한다", (key) => {
    // When
    const create = () => CategoryIcon.create(key);

    // Then
    expect(create).toThrow(expect.objectContaining({ errorCode: ErrorCode.SYS_0002 }));
  });
});
