import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { StubUserTimezoneReader } from "#test/doubles/identity/stub-user-timezone.reader";

import { ResolveTodoTimezoneUseCase } from "./resolve-todo-timezone.use-case.js";

const USER_ID = UserId.reconstitute("user");

function resolverWith(stored: string | null) {
  const ownerTimezone = new StubUserTimezoneReader(
    new Map(stored == null ? [] : [[USER_ID.value, stored]]),
  );
  return { resolver: new ResolveTodoTimezoneUseCase({ ownerTimezone }), ownerTimezone };
}

describe("할 일 쓰기의 시간대", () => {
  it.each([
    {
      name: "요청 헤더가 먼저다",
      requested: "America/New_York",
      stored: "Asia/Seoul",
      resolved: "America/New_York",
    },
    {
      name: "헤더가 없으면 저장값이다",
      requested: undefined,
      stored: "Europe/London",
      resolved: "Europe/London",
    },
    {
      name: "잘못된 헤더도 저장값이다",
      requested: "Mars/Phobos",
      stored: "Europe/London",
      resolved: "Europe/London",
    },
    {
      name: "UTC 헤더(기기 시간대를 못 읽은 출시 앱)는 보고하지 않은 것이라 저장값이다",
      requested: "UTC",
      stored: "Asia/Seoul",
      resolved: "Asia/Seoul",
    },
    {
      name: "UTC 헤더에 저장값이 없으면 기본값이다",
      requested: "Etc/UTC",
      stored: null,
      resolved: "Asia/Seoul",
    },
    { name: "저장된 UTC는 진짜 UTC로 본다", requested: undefined, stored: "UTC", resolved: "UTC" },
    {
      name: "저장값이 없으면 기본값이다",
      requested: undefined,
      stored: null,
      resolved: "Asia/Seoul",
    },
    {
      name: "저장값이 잘못됐으면 기본값이다",
      requested: undefined,
      stored: "Mars/Phobos",
      resolved: "Asia/Seoul",
    },
  ])("$name", async ({ requested, stored, resolved }) => {
    // Given
    const { resolver } = resolverWith(stored);
    // When
    const timezone = await resolver.execute(USER_ID, requested);
    // Then
    expect(timezone).toBe(resolved);
  });

  it("유효한 헤더가 있으면 저장값을 읽지 않는다", async () => {
    // Given
    const { resolver, ownerTimezone } = resolverWith("Asia/Seoul");
    // When
    await resolver.execute(USER_ID, "America/New_York");
    // Then
    expect(ownerTimezone.readCount).toBe(0);
  });
});
