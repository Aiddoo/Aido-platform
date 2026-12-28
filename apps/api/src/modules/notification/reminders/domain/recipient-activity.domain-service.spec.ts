import {
  hasUsedAppRecently,
  lastUseRangeWithin,
  recipientActivityStatusOf,
} from "./recipient-activity.domain-service.js";

const TODAY = Temporal.PlainDate.from("2026-12-26");
const LONG_AGO = Temporal.Instant.from("2025-01-01T00:00:00Z");

function noonBefore(days: number): Temporal.Instant {
  return TODAY.subtract({ days })
    .toZonedDateTime({ timeZone: "Asia/Seoul", plainTime: "12:00" })
    .toInstant();
}

describe("recipientActivityStatusOf — 유저 상태", () => {
  it.each([
    { joined: 7, lastUsed: 0, state: "new" },
    { joined: 7, lastUsed: 7, state: "new" },
    { joined: 8, lastUsed: 0, state: "active" },
    { joined: 100, lastUsed: 3, state: "active" },
    { joined: 100, lastUsed: 4, state: "fading" },
    { joined: 100, lastUsed: 7, state: "fading" },
    { joined: 100, lastUsed: 8, state: "resting" },
    { joined: 100, lastUsed: 9, state: "resting" },
  ])(
    "가입 뒤 [$joined]일, 마지막 활동 뒤 [$lastUsed]일이면 [$state]다",
    ({ joined, lastUsed, state }) => {
      // When
      const status = recipientActivityStatusOf(
        {
          createdAt: noonBefore(joined),
          lastActiveAt: noonBefore(lastUsed),
          timezone: "Asia/Seoul",
        },
        TODAY,
      );

      // Then
      expect(status).toEqual({ state, daysSinceLastUse: lastUsed });
    },
  );

  it("앱을 연 적이 없으면 가입한 때를 마지막 활동으로 본다", () => {
    // When
    const status = recipientActivityStatusOf(
      { createdAt: noonBefore(8), lastActiveAt: null, timezone: "Asia/Seoul" },
      TODAY,
    );

    // Then
    expect(status).toEqual({ state: "resting", daysSinceLastUse: 8 });
  });

  it("같은 순간에 쓴 사람도 저마다의 달력으로 센다", () => {
    // Given
    // 서울은 12월 18일 08시, 뉴욕은 12월 17일 18시
    const lastActiveAt = Temporal.Instant.from("2026-12-17T23:00:00Z");

    // When
    const days = ["Asia/Seoul", "America/New_York"].map(
      (timezone) =>
        recipientActivityStatusOf({ createdAt: LONG_AGO, lastActiveAt, timezone }, TODAY)
          .daysSinceLastUse,
    );

    // Then
    expect(days).toEqual([8, 9]);
  });
});

describe("lastUseRangeWithin — SQL 후보 범위", () => {
  it("범위의 첫날 자정부터 마지막 날이 끝날 때까지다", () => {
    // When
    const range = lastUseRangeWithin(["Asia/Seoul"], TODAY, { min: 1, max: 3 });

    // Then
    expect(range).toEqual({
      since: Temporal.Instant.from("2026-12-22T15:00:00Z"),
      until: Temporal.Instant.from("2026-12-25T15:00:00Z"),
    });
  });
});

describe("hasUsedAppRecently — 방금 쓴 사람", () => {
  it.each([
    { lastActiveAt: "2026-12-26T10:00:00Z", isRecent: false },
    { lastActiveAt: "2026-12-26T10:00:01Z", isRecent: true },
    { lastActiveAt: null, isRecent: false },
  ])(
    "10시 30분에 마지막 활동이 [$lastActiveAt]이면 [$isRecent]다",
    ({ lastActiveAt, isRecent }) => {
      // When
      const result = hasUsedAppRecently(
        lastActiveAt == null ? null : Temporal.Instant.from(lastActiveAt),
        Temporal.Instant.from("2026-12-26T10:30:00Z"),
      );

      // Then
      expect(result).toBe(isRecent);
    },
  );
});
