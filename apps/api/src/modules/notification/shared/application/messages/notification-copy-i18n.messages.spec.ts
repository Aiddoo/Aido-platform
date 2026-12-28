import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";

const translator = await createTestMessageTranslator();

describe("MessageTranslatorPort — 알림 문구", () => {
  it.each([
    [0, "Starts in 0 minutes"],
    [1, "Starts in 1 minute"],
    [2, "Starts in 2 minutes"],
    ["1", "Starts in 1 minutes"],
  ] as const)("영어 알림에서 숫자 count로만 복수형을 고른다 (%j)", (count, expected) => {
    // Given
    const key = "notification.scheduler.TODO_REMINDER_CUSTOM.default.body";

    // When
    const body = translator.translate(key, { locale: "en", values: { count } });

    // Then
    expect(body).toBe(expected);
  });

  it("인자를 생략하면 기본 복수형의 자리표시자를 그대로 둔다", () => {
    // Given
    const key = "notification.scheduler.TODO_REMINDER_CUSTOM.default.body";

    // When
    const body = translator.translate(key, { locale: "en" });

    // Then
    expect(body).toBe("Starts in {count} minutes");
  });

  it("이름에 들어간 중괄호와 치환 문자를 다시 해석하지 않는다", () => {
    // Given
    const name = "{name} {{x}} $&";

    // When
    const label = translator.translate("notification.parts.name.known", {
      locale: "ko",
      values: { name },
    });

    // Then
    expect(label).toBe("{name} {{x}} $&님");
  });
});
