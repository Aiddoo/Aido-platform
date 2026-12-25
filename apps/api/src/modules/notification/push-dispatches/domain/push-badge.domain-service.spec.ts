import {
  carriesUnreadBadge,
  groupPushBadgeAudiences,
  pushBadgeFor,
} from "./push-badge.domain-service.js";

describe("푸시 배지 대상", () => {
  it.each([
    ["1.17.0", true],
    ["1.17.3", true],
    ["2.0.0", true],
    ["1.16.9", false],
    ["1.15.1", false],
    [null, false],
  ] as const)("앱 %s 기기에 배지를 싣는지: %s", (appVersion, expected) => {
    // When
    const carries = carriesUnreadBadge(appVersion);

    // Then
    expect(carries).toBe(expected);
  });

  it("배지를 싣는 기기를 보는 알림이 같은 앱끼리 묶고 한 사람은 묶음마다 한 번만 센다", () => {
    // Given
    const devices = [
      { userId: "user-1", appVersion: "2.0.0" },
      { userId: "user-1", appVersion: "1.19.0" },
      { userId: "user-1", appVersion: "1.17.2" },
      { userId: "user-2", appVersion: "1.19.0" },
      { userId: "user-3", appVersion: "1.16.0" },
      { userId: "user-3", appVersion: null },
    ];

    // When
    const audiences = groupPushBadgeAudiences(devices);

    // Then
    expect(audiences).toEqual([
      { scope: "since-2.0.0", userIds: ["user-1"], types: undefined },
      {
        scope: "all",
        userIds: ["user-1", "user-2"],
        types: expect.not.arrayContaining(["VOICE_NOTE_DIGEST_READY"]),
      },
    ]);
  });

  it("기기의 앱이 보는 단계의 수를 싣고, 안 읽은 알림이 없으면 0, 배지를 못 맞추는 앱이면 싣지 않는다", () => {
    // Given
    const counts = new Map([
      ["since-2.0.0", new Map([["user-1", 5]])],
      ["all", new Map([["user-1", 4]])],
    ] as const);
    const devices = [
      { userId: "user-1", appVersion: "2.0.0" },
      { userId: "user-1", appVersion: "1.19.0" },
      { userId: "user-2", appVersion: "1.19.0" },
      { userId: "user-1", appVersion: "1.16.0" },
    ];

    // When
    const badges = devices.map((device) => pushBadgeFor(device, counts));

    // Then
    expect(badges).toEqual([5, 4, 0, null]);
  });
});
