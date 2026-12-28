import { supportsFirstReport } from "./first-report.domain-service.js";

describe("supportsFirstReport", () => {
  it.each([
    { appVersion: undefined, expected: false },
    { appVersion: "", expected: false },
    { appVersion: "1.19.0", expected: false },
    { appVersion: "1.99.99", expected: false },
    { appVersion: "2.0.0", expected: true },
    { appVersion: "2.0.1", expected: true },
  ])("앱 버전 [$appVersion]이면 첫 리포트 지원은 [$expected]다", ({ appVersion, expected }) => {
    // When
    const isSupported = supportsFirstReport(appVersion);

    // Then
    expect(isSupported).toBe(expected);
  });
});
