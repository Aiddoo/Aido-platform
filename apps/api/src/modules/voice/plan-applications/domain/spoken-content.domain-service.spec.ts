import { hasSpokenContent } from "./spoken-content.domain-service.js";

describe("hasSpokenContent", () => {
  it.each(["음", "음... 어 그러니까", "um uh", "Hmm.", "?!", "🏃 …", "ㅋㅋㅋ", "123"])(
    "군말·기호뿐인 %j은 물을 말이 없다",
    (text) => {
      // Given
      const spoken = text;
      // When
      const result = hasSpokenContent(spoken);
      // Then
      expect(result).toBe(false);
    },
  );

  it.each(["약", "음 약 먹기", "아이 데리러 가기", "어머니께 전화", "um gym", "3시 회의", "薬"])(
    "뜻이 있는 말이 하나라도 있는 %j은 묻는다",
    (text) => {
      // Given
      const spoken = text;
      // When
      const result = hasSpokenContent(spoken);
      // Then
      expect(result).toBe(true);
    },
  );
});
