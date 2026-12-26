import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { StubUserLocalePreferenceReader } from "#test/doubles/ai-assistance/stub-ai-parsing-readers";

import { ResolveRequestLocaleUseCase } from "./resolve-request-locale.use-case.js";

const USER_ID = UserId.reconstitute("user-1");

function setup() {
  const reader = new StubUserLocalePreferenceReader();
  return { reader, useCase: new ResolveRequestLocaleUseCase({ localePreferenceReader: reader }) };
}

describe("ResolveRequestLocaleUseCase — 요청의 시간대와 언어", () => {
  it("헤더가 모두 있으면 저장된 설정을 조회하지 않는다", async () => {
    // Given
    const { reader, useCase } = setup();
    // When
    const result = await useCase.execute(USER_ID, {
      timezone: "America/Los_Angeles",
      requestedLocale: "en",
    });
    // Then
    expect(result).toEqual({ timezone: "America/Los_Angeles", locale: "en" });
    expect(reader.readCount).toBe(0);
  });

  it("X-Timezone이 없으면 저장된 시간대를 쓰고 헤더 언어는 유지한다", async () => {
    // Given
    const { reader, useCase } = setup();
    reader.preferences.set("user-1", { timezone: "Asia/Seoul", locale: "ko" });
    // When
    const result = await useCase.execute(USER_ID, {
      timezone: undefined,
      requestedLocale: "en",
    });
    // Then
    expect(result).toEqual({ timezone: "Asia/Seoul", locale: "en" });
  });

  it("Accept-Language가 없으면 ko 대신 저장된 언어를 쓴다", async () => {
    // Given
    const { reader, useCase } = setup();
    reader.preferences.set("user-1", { timezone: "UTC", locale: "en" });
    // When
    const result = await useCase.execute(USER_ID, {
      timezone: "Asia/Seoul",
      requestedLocale: null,
    });
    // Then
    expect(result).toEqual({ timezone: "Asia/Seoul", locale: "en" });
  });
});
