import { ErrorCode } from "@aido/api/errors";

import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createUserSettingsFixture } from "#test/fixtures/identity/user-settings-scenario.fixture";

import { UserPreferenceLogEvent } from "../user-preferences.log-events.js";
import { GetPreferenceUseCase } from "./get-preference.use-case.js";
import { UpdatePreferenceUseCase } from "./update-preference.use-case.js";

describe("UpdatePreference — 부분 수정과 리마인더 즉시 반영", () => {
  it("조회 캐시에 유료 권한이 남아도 변경할 때 만료된 설정은 저장하지 않는다", async () => {
    // Given
    const fixture = createUserSettingsFixture();
    fixture.entitlement.can = async () => true;
    const useCase = new UpdatePreferenceUseCase(fixture);

    // When
    const update = useCase.execute({ userId: fixture.userId, morningReminderHour: 7 });

    // Then
    await expect(update).rejects.toMatchObject({ errorCode: ErrorCode.PREFERENCE_1701 });
    expect(fixture.preferenceRepository.stored(fixture.userId)).toEqual(fixture.preference);
    expect(fixture.reminderEnqueuer.jobs).toEqual([]);
  });

  it("이미 적용한 설정을 다시 보내면 캐시와 리마인더 작업을 그대로 둔다", async () => {
    // Given
    const fixture = createUserSettingsFixture({ premium: true });
    await fixture.preferenceReader.execute(UserId.reconstitute(fixture.userId));
    const useCase = new UpdatePreferenceUseCase(fixture);

    // When
    const result = await useCase.execute({
      userId: fixture.userId,
      pushEnabled: fixture.preference.pushEnabled,
      morningReminderHour: fixture.preference.morningReminderHour,
    });

    // Then
    expect(result.pushEnabled).toBe(fixture.preference.pushEnabled);
    expect(fixture.cache.snapshots.has(fixture.userId)).toBe(true);
    expect(fixture.reminderTimezoneCache.activeTimezoneInvalidations).toBe(0);
    expect(fixture.reminderEnqueuer.jobs).toEqual([]);
  });

  it("false·0을 저장하고 미지정 필드·streak를 보존하며 캐시를 갱신한다", async () => {
    // Given
    const fixture = createUserSettingsFixture({
      preference: {
        pushEnabled: true,
        nightPushEnabled: true,
        weatherMorningMinute: 37,
        currentStreak: 3,
        longestStreak: 9,
        lastCompletedDate: Temporal.PlainDate.from("2026-01-16"),
      },
    });
    const query = new GetPreferenceUseCase(fixture);
    await query.execute({ userId: fixture.userId });
    fixture.reminderTimezoneCache.activeTimezones.add("UTC");
    // When
    const result = await new UpdatePreferenceUseCase(fixture).execute({
      userId: fixture.userId,
      pushEnabled: false,
      weatherMorningMinute: 0,
      nightPushEnabled: undefined,
    });
    const reloaded = await query.execute({ userId: fixture.userId });
    // Then
    expect(fixture.preferenceRepository.stored(fixture.userId)).toEqual({
      ...fixture.preference,
      pushEnabled: false,
      weatherMorningMinute: 0,
    });
    expect(result).toMatchObject({
      pushEnabled: false,
      nightPushEnabled: true,
      weatherMorningMinute: 0,
    });
    expect(reloaded).toMatchObject({ pushEnabled: false, weatherMorningMinute: 0 });
    expect(fixture.reminderTimezoneCache.activeTimezones.size).toBe(0);
    expect(fixture.reminderEnqueuer.jobs).toEqual([]);
  });
  it("프리미엄 변경은 최신 저장 타임존으로 잡을 등록하고 지정한 리마인더 필드만 바꾼다", async () => {
    // Given
    const fixture = createUserSettingsFixture({
      premium: true,
      preference: { timezone: "Asia/Seoul", eveningReminderHour: 20 },
    });
    await fixture.preferenceReader.execute(UserId.reconstitute(fixture.userId));
    // When
    const result = await new UpdatePreferenceUseCase(fixture).execute({
      userId: fixture.userId,
      morningReminderHour: 7,
      morningReminderMinute: 0,
    });
    // Then
    expect(result).toMatchObject({
      morningReminderHour: 7,
      morningReminderMinute: 0,
      eveningReminderHour: 20,
    });
    expect(fixture.preferenceRepository.stored(fixture.userId)).toEqual({
      ...fixture.preference,
      morningReminderHour: 7,
      morningReminderMinute: 0,
    });
    expect(fixture.cache.snapshots.has(fixture.userId)).toBe(false);
    expect(fixture.reminderEnqueuer.jobs).toEqual([
      {
        userId: fixture.userId,
        timezone: "Asia/Seoul",
        morningReminderHour: 7,
        morningReminderMinute: 0,
        eveningReminderHour: undefined,
        eveningReminderMinute: undefined,
      },
    ]);
  });
  it("설정 행이 없는 기존 사용자도 첫 weather 수정에서 여섯 입력을 모두 저장한다", async () => {
    // Given
    const fixture = createUserSettingsFixture({ preference: null });
    const changes = {
      weatherMorningEnabled: false,
      weatherMorningHour: 9,
      weatherMorningMinute: 37,
      weatherEveningEnabled: false,
      weatherEveningHour: 22,
      weatherEveningMinute: 43,
    };
    // When
    const result = await new UpdatePreferenceUseCase(fixture).execute({
      userId: fixture.userId,
      ...changes,
    });
    // Then
    expect(result).toMatchObject(changes);
    expect(fixture.preferenceRepository.stored(fixture.userId)).toMatchObject(changes);
    expect(fixture.reminderTimezoneCache.activeTimezoneInvalidations).toBe(1);
    expect(fixture.reminderEnqueuer.jobs).toEqual([]);
  });
  it.each([
    {
      description: "무료 리마인더 변경",
      premium: false,
      changes: { morningReminderHour: 13 },
      errorCode: ErrorCode.PREFERENCE_1701,
    },
    {
      description: "무료 사용자가 저녁 리마인더의 분만 0으로 변경",
      premium: false,
      changes: { eveningReminderMinute: 0 },
      errorCode: ErrorCode.PREFERENCE_1701,
    },
    {
      description: "프리미엄의 범위 밖 아침",
      premium: true,
      changes: { morningReminderHour: 13 },
      errorCode: ErrorCode.PREFERENCE_1702,
    },
    {
      description: "프리미엄의 범위 밖 저녁",
      premium: true,
      changes: { eveningReminderHour: 11 },
      errorCode: ErrorCode.PREFERENCE_1702,
    },
    {
      description: "무효한 timezone",
      premium: false,
      changes: { timezone: "Invalid/Timezone" },
      errorCode: ErrorCode.SYS_0002,
    },
  ])(
    "$description: 오류 우선순위를 유지하고 저장·캐시·잡을 변경하지 않는다",
    async ({ premium, changes, errorCode }) => {
      // Given
      const fixture = createUserSettingsFixture({ premium });
      await fixture.preferenceReader.execute(UserId.reconstitute(fixture.userId));
      const snapshot = fixture.cache.snapshots.get(fixture.userId);
      // When
      const pending = new UpdatePreferenceUseCase(fixture).execute({
        userId: fixture.userId,
        ...changes,
      });
      // Then
      await expect(pending).rejects.toMatchObject({ errorCode });
      expect(fixture.preferenceRepository.stored(fixture.userId)).toEqual(fixture.preference);
      expect(fixture.cache.snapshots.get(fixture.userId)).toEqual(snapshot);
      expect(fixture.reminderEnqueuer.jobs).toEqual([]);
    },
  );
  it("IANA 별칭은 다른 이름으로 바꾸지 않고 대소문자만 맞춰 저장하고 새 응답에 반영한다", async () => {
    // Given
    const fixture = createUserSettingsFixture({ preference: { timezone: "Asia/Seoul" } });
    const query = new GetPreferenceUseCase(fixture);
    await query.execute({ userId: fixture.userId });
    // When
    await new UpdatePreferenceUseCase(fixture).execute({
      userId: fixture.userId,
      timezone: "asia/kolkata",
    });
    // Then
    expect(fixture.preferenceRepository.stored(fixture.userId)?.timezone).toBe("Asia/Kolkata");
    expect((await query.execute({ userId: fixture.userId })).timezone).toBe("Asia/Kolkata");
  });
  it.each(["+09:00", "UTC", "Etc/UTC"])(
    "%s는 오류 없이 저장하지 않고 나머지 설정만 바꾼다",
    async (timezone) => {
      // Given
      const fixture = createUserSettingsFixture({
        preference: { timezone: "Asia/Seoul", pushEnabled: false },
      });
      // When
      await new UpdatePreferenceUseCase(fixture).execute({
        userId: fixture.userId,
        timezone,
        pushEnabled: true,
      });
      // Then
      expect(fixture.preferenceRepository.stored(fixture.userId)).toMatchObject({
        timezone: "Asia/Seoul",
        pushEnabled: true,
      });
      expect(fixture.todoTimezoneRebase.enqueued).toEqual([]);
    },
  );
  it("저장하지 않은 시간대만 보내면 활성 시간대 목록을 비우지 않는다", async () => {
    // Given
    const fixture = createUserSettingsFixture({ preference: { timezone: "Asia/Seoul" } });
    // When
    await new UpdatePreferenceUseCase(fixture).execute({ userId: fixture.userId, timezone: "UTC" });
    // Then
    expect(fixture.reminderTimezoneCache.activeTimezoneInvalidations).toBe(0);
  });
  it("이름만 다른 같은 시간대는 쓰지 않고 재계산 작업도 넣지 않는다", async () => {
    // Given
    const fixture = createUserSettingsFixture({ preference: { timezone: "Asia/Calcutta" } });
    // When
    await new UpdatePreferenceUseCase(fixture).execute({
      userId: fixture.userId,
      timezone: "Asia/Kolkata",
    });
    // Then
    expect(fixture.preferenceRepository.stored(fixture.userId)?.timezone).toBe("Asia/Calcutta");
    expect(fixture.todoTimezoneRebase.enqueued).toEqual([]);
  });
  it("활성 timezone 캐시 삭제 실패를 전달하며 이미 저장된 설정을 되돌리지 않는다", async () => {
    // Given
    // 이전 설정 응답이 캐시되어 있고 목록 무효화가 실패한다.
    const fixture = createUserSettingsFixture();
    await fixture.preferenceReader.execute(UserId.reconstitute(fixture.userId));
    const failure = new Error("synthetic cache unavailable");
    const useCase = new UpdatePreferenceUseCase({
      ...fixture,
      reminderTimezoneCache: {
        invalidateActiveTimezones: async () => {
          throw failure;
        },
      },
    });

    // When
    const result = useCase.execute({ userId: fixture.userId, pushEnabled: false });

    // Then
    await expect(result).rejects.toBe(failure);
    expect(fixture.preferenceRepository.stored(fixture.userId)).toMatchObject({
      pushEnabled: false,
    });
    expect(fixture.cache.snapshots.has(fixture.userId)).toBe(false);
    expect(fixture.reminderEnqueuer.jobs).toEqual([]);
  });
  it("timezone 목록 무효화가 완료될 때까지 응답과 완료 로그를 기다린다", async () => {
    // Given
    // 새 timezone은 저장할 수 있지만 캐시 삭제가 아직 완료되지 않았다.
    const fixture = createUserSettingsFixture();
    const entered = Promise.withResolvers<void>();
    const deletion = Promise.withResolvers<void>();
    const useCase = new UpdatePreferenceUseCase({
      ...fixture,
      reminderTimezoneCache: {
        invalidateActiveTimezones: () => {
          entered.resolve();
          return deletion.promise;
        },
      },
    });

    // When
    const execution = useCase.execute({ userId: fixture.userId, timezone: "Asia/Seoul" });
    try {
      await entered.promise;

      // Then
      expect(fixture.logger.messages).toEqual([]);

      deletion.resolve();
      await expect(execution).resolves.toMatchObject({ timezone: "Asia/Seoul" });
      expect(fixture.logger.messages).toMatchObject([
        { event: UserPreferenceLogEvent.UPDATED, timezone: "Asia/Seoul" },
      ]);
    } finally {
      deletion.resolve();
      await execution;
    }
  });

  it.each([
    { name: "시간대를 바꾸면 재계산 작업을 등록한다", timezone: "America/New_York", enqueued: 1 },
    { name: "같은 시간대를 보내면 등록하지 않는다", timezone: "Asia/Seoul", enqueued: 0 },
    { name: "시간대가 없는 수정은 등록하지 않는다", timezone: undefined, enqueued: 0 },
  ])("$name", async ({ timezone, enqueued }) => {
    // Given
    const fixture = createUserSettingsFixture({ preference: { timezone: "Asia/Seoul" } });
    // When
    await new UpdatePreferenceUseCase(fixture).execute({ userId: fixture.userId, timezone });
    // Then
    expect(fixture.todoTimezoneRebase.enqueued).toHaveLength(enqueued);
  });
});
