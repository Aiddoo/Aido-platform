import { describe, expect, it } from "vitest";

import { featureDiscoveryResponseSchema } from "../src/contracts/app-config/v1/index.js";

describe("기능 발견 응답 계약", () => {
  it("활성 설정의 필수 정보 누락과 비활성 설정의 추가 정보 노출을 거부한다", () => {
    // When
    const enabledWithoutCampaign = featureDiscoveryResponseSchema.safeParse({ enabled: true });
    const disabledWithCampaign = featureDiscoveryResponseSchema.safeParse({
      enabled: false,
      campaignId: "feature-discovery-2026-08",
    });

    // Then
    expect(enabledWithoutCampaign.success).toBe(false);
    expect(disabledWithCampaign.success).toBe(false);
  });

  it.each([
    ["2028-02-29T00:00Z", true],
    ["2028-02-29T23:59:59Z", true],
    ["2028-02-29T23:59:59.123456Z", true],
    ["2027-02-29T00:00Z", false],
    ["2028-02-29T00:00", false],
    ["2028-02-29T00:00+00:00", false],
  ])("출시 시각 %s의 달력 날짜와 UTC 표기를 검사한다", (launchedAt, valid) => {
    // Given
    const campaign = {
      enabled: true,
      campaignId: "intro",
      minAppVersion: "1.8.0",
      launchedAt,
      autoOpen: true,
    };

    // When
    const result = featureDiscoveryResponseSchema.safeParse(campaign);

    // Then
    expect(result.success).toBe(valid);
  });

  it("SemVer가 아닌 버전과 UTC가 아닌 출시 시각을 거부한다", () => {
    // When
    const nonSemanticVersion = featureDiscoveryResponseSchema.safeParse({
      enabled: true,
      campaignId: "feature-discovery-2026-08",
      minAppVersion: "1.8",
      launchedAt: "2026-08-01T00:00:00.000Z",
      autoOpen: true,
    });
    const nonUtcLaunchedAt = featureDiscoveryResponseSchema.safeParse({
      enabled: true,
      campaignId: "feature-discovery-2026-08",
      minAppVersion: "1.8.0",
      launchedAt: "2026-08-01T09:00:00.000+09:00",
      autoOpen: true,
    });

    // Then
    expect(nonSemanticVersion.success).toBe(false);
    expect(nonUtcLaunchedAt.success).toBe(false);
  });
});
