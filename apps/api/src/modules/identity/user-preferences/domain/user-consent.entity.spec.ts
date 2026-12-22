import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { UserConsent } from "./user-consent.entity.js";

const NOW = Temporal.Instant.from("2027-01-01T09:00:00Z");
const LATER = NOW.add({ hours: 1 });
const VERSION = "2026-10-26";
const NEXT_VERSION = "2026-11-04";

function createConsent(): UserConsent {
  return UserConsent.create(UserId.reconstitute("user-1"), {
    termsAgreedAt: NOW,
    privacyAgreedAt: NOW,
    agreedTermsVersion: "1.0",
  });
}

describe("UserConsent", () => {
  it("광고성 푸시 동의는 광고성 수신 동의와 따로 바뀌고, 이미 철회했으면 바꾸지 않는다", () => {
    // Given
    const consent = createConsent();

    // When
    const changed = [
      consent.changeMarketingPush(false, NOW),
      consent.changeMarketingPush(true, NOW),
      consent.changeMarketingPush(true, NOW),
      consent.changeMarketingPush(true, LATER),
    ];

    // Then
    expect(changed).toEqual([false, true, false, true]);
    expect(consent.toPrimitives()).toMatchObject({
      marketingAgreedAt: null,
      marketingPushAgreedAt: LATER,
    });
  });

  it("AI 데이터 처리를 거부해도 답한 안내 버전을 남기고, 같은 거부는 바꾸지 않는다", () => {
    // Given
    const consent = createConsent();

    // When
    const answered = [
      consent.answerAiDataSharing({ agreed: false, version: VERSION, now: NOW }),
      consent.answerAiDataSharing({ agreed: false, version: VERSION, now: LATER }),
    ];

    // Then
    expect(answered).toEqual([true, false]);
    expect(consent.toPrimitives()).toMatchObject({
      aiDataSharingAgreedAt: null,
      aiDataSharingVersion: VERSION,
    });
  });

  it("AI 데이터 처리 동의를 새 안내에서 철회하면 동의 시각을 지우고 새 버전을 남긴다", () => {
    // Given
    const consent = createConsent();
    consent.answerAiDataSharing({ agreed: true, version: VERSION, now: NOW });

    // When
    const withdrawn = consent.answerAiDataSharing({
      agreed: false,
      version: NEXT_VERSION,
      now: LATER,
    });

    // Then
    expect(withdrawn).toBe(true);
    expect(consent.toPrimitives()).toMatchObject({
      aiDataSharingAgreedAt: null,
      aiDataSharingVersion: NEXT_VERSION,
      termsAgreedAt: NOW,
    });
  });
});
