import type { PreferenceSettingsReadModel } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import { UserPreferenceReaderAdapter } from "#api/modules/identity/user-preferences/infrastructure/adapters/user-preference-reader.adapter";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { InMemoryUserNotificationSettings } from "#test/doubles/notification/in-memory-user-notification-settings";
import { createUserSettingsFixture } from "#test/fixtures/identity/user-settings-scenario.fixture";
import { createNotificationDeliveryPreferenceFixture } from "#test/fixtures/notification/notification-delivery-preference.fixture";

import { CachedNotificationRecipientPreferenceAdapter } from "./cached-notification-recipient-preference.adapter.js";

describe("CachedNotificationRecipientPreferenceAdapter - 수신자 언어와 공유 설정 조회", () => {
  function createFixture() {
    const settings = createUserSettingsFixture({ preference: { locale: "en", currentStreak: 17 } });
    const userSettings = new InMemoryUserNotificationSettings();
    const preferenceReader = new UserPreferenceReaderAdapter(settings.preferenceReader);
    const reader = new CachedNotificationRecipientPreferenceAdapter(userSettings, preferenceReader);
    return { ...settings, userSettings, reader };
  }

  it("공유 캐시에는 알림·REST 설정만 저장하고 streak 상태를 포함하지 않는다", async () => {
    // Given
    const fixture = createFixture();

    // When
    const preference = await fixture.reader.getPreference(UserId.reconstitute(fixture.userId));
    const cached = fixture.cache.snapshots.get(fixture.userId);

    // Then
    expect(preference.locale).toBe("en");
    expect(cached).toEqual(preference);
    expect(cached).not.toHaveProperty("currentStreak");
    expect(cached).not.toHaveProperty("lastCompletedDate");
    expect(fixture.userSettings.preferenceBatchReads).toEqual([]);
  });

  it("설정이 없는 사용자는 저장된 기본 설정 없이 기본 언어로 조회한다", async () => {
    // Given
    const settings = createUserSettingsFixture({ preference: null });
    const reader = new CachedNotificationRecipientPreferenceAdapter(
      new InMemoryUserNotificationSettings(),
      new UserPreferenceReaderAdapter(settings.preferenceReader),
    );

    // When
    const preference = await reader.getPreference(UserId.reconstitute(settings.userId));

    // Then
    expect(preference).toMatchObject({
      pushEnabled: true,
      nightPushEnabled: true,
      timezone: "UTC",
      locale: "ko",
    });
    expect(settings.preferenceRepository.stored(settings.userId)).toBeUndefined();
  });

  it("locale이 없는 기존 캐시는 DB 조회 없이 한국어로 읽는다", async () => {
    // Given
    const fixture = createFixture();
    const preference = await fixture.reader.getPreference(UserId.reconstitute(fixture.userId));
    const snapshot: PreferenceSettingsReadModel = { ...preference };
    delete snapshot.locale;
    fixture.cache.snapshots.set(fixture.userId, snapshot);

    // When
    const locale = await fixture.reader.getLocale(UserId.reconstitute(fixture.userId));

    // Then
    expect(locale).toBe("ko");
    expect(fixture.cache.snapshots.get(fixture.userId)).toEqual(snapshot);
  });

  it.each([
    ["ko", "ko"],
    ["en", "en"],
    // 지원하지 않는 언어는 앱처럼 영어로 보낸다
    ["fr", "en"],
  ])("저장 언어 %s를 지원 언어 %s로 읽는다", async (storedLocale, expectedLocale) => {
    // Given
    const fixture = createFixture();
    const preference = await fixture.preferenceRepository.getByUserId(
      UserId.reconstitute(fixture.userId),
    );
    preference.changeLocale(storedLocale);
    await fixture.preferenceRepository.save(preference);

    // When
    const locale = await fixture.reader.getLocale(UserId.reconstitute(fixture.userId));

    // Then
    expect(locale).toBe(expectedLocale);
  });

  it("중복 수신자를 제거해 한 번의 batch 조회로 언어를 읽고 없는 설정은 한국어로 채운다", async () => {
    // Given
    const fixture = createFixture();
    fixture.userSettings.preferences.set(
      "english",
      createNotificationDeliveryPreferenceFixture({ locale: "en" }),
    );

    // When
    const localeOf = await fixture.reader.getLocales([
      UserId.reconstitute("english"),
      UserId.reconstitute("legacy"),
      UserId.reconstitute("english"),
    ]);

    // Then
    expect(["english", "legacy"].map(localeOf)).toEqual(["en", "ko"]);
    expect(fixture.userSettings.preferenceBatchReads).toEqual([["english", "legacy"]]);
  });

  it("같은 ID를 한 번만 읽고 수신자마다 언어와 발송 시간대를 함께 결정한다", async () => {
    // Given
    const { userSettings, reader } = createFixture();
    userSettings.preferences.set(
      "legacy",
      createNotificationDeliveryPreferenceFixture({ locale: " ", timezone: "UTC" }),
    );
    userSettings.preferences.set(
      "abroad",
      createNotificationDeliveryPreferenceFixture({
        locale: "en-US",
        timezone: "America/Los_Angeles",
      }),
    );
    userSettings.preferences.set(
      "unsupported",
      createNotificationDeliveryPreferenceFixture({ locale: "ja", timezone: "+09:00" }),
    );
    const users = ["abroad", "missing", "legacy", "unsupported", "abroad"].map((id) =>
      UserId.reconstitute(id),
    );

    // When
    const recipientOf = await reader.getRecipientLookup(users);

    // Then
    expect(users.map(recipientOf).map(({ locale, timezone }) => [locale, timezone.value])).toEqual([
      ["en", "America/Los_Angeles"],
      ["ko", "Asia/Seoul"],
      ["ko", "Asia/Seoul"],
      ["en", "Asia/Seoul"],
      ["en", "America/Los_Angeles"],
    ]);
    expect(userSettings.preferenceBatchReads).toEqual([
      ["abroad", "missing", "legacy", "unsupported"],
    ]);
  });

  it("수신자가 없으면 batch 저장소를 조회하지 않는다", async () => {
    // Given
    const fixture = createFixture();

    // When
    await fixture.reader.getLocales([]);
    await fixture.reader.getRecipientLookup([]);

    // Then
    expect(fixture.userSettings.preferenceBatchReads).toEqual([]);
  });
});
