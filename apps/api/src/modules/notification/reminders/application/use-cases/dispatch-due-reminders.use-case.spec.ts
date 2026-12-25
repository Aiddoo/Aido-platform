import {
  RecordingEveningReminderSender,
  RecordingReminderSender,
} from "#test/doubles/notification/recording-reminder-senders";
import { RecordingTimezoneReminderEnqueuer } from "#test/doubles/notification/recording-timezone-reminder-enqueuer";
import { TEST_CUID } from "#test/fixtures/identity/user-id.fixture";

import { timezoneContextAt } from "../../domain/local-clock.domain-service.js";
import { DispatchDueRemindersUseCase } from "./dispatch-due-reminders.use-case.js";

const seoulAt = (instant: string) =>
  timezoneContextAt(Temporal.Instant.from(instant), "Asia/Seoul");

/** 서울 2024-01-16 18:00 */
const EVENING = "2024-01-16T09:00:00Z";

function createHarness() {
  const senders = {
    morningReminder: new RecordingReminderSender(),
    eveningReminder: new RecordingEveningReminderSender(),
    weeklyReport: new RecordingReminderSender(),
    monthlyReport: new RecordingReminderSender(),
    weeklyAchievement: new RecordingReminderSender(),
    winback: new RecordingReminderSender(),
    nudgeSuggest: new RecordingReminderSender(),
    lunchNudge: new RecordingReminderSender(),
    streakAtRisk: new RecordingReminderSender(),
    onboarding: new RecordingReminderSender(),
    weatherMorning: new RecordingReminderSender(),
    weatherEvening: new RecordingReminderSender(),
  };
  const enqueuer = new RecordingTimezoneReminderEnqueuer();
  const dueReminders = new DispatchDueRemindersUseCase({ ...senders, enqueuer });
  return { dueReminders, senders, enqueuer };
}

describe("DispatchDueRemindersUseCase — 이 분에 보낼 알림 고르기", () => {
  describe("정해진 시각에만 보내는 알림", () => {
    it.each([
      // 2024-01-15 = 월요일
      {
        name: "월요일 11:30 주간 달성",
        at: "2024-01-15T02:30:00Z",
        key: "weeklyAchievement",
        calls: 1,
      },
      {
        name: "일요일 11:30 주간 달성 없음",
        at: "2024-01-14T02:30:00Z",
        key: "weeklyAchievement",
        calls: 0,
      },
      { name: "로컬 16:00 Win-back", at: "2024-01-16T07:00:00Z", key: "winback", calls: 1 },
      // sweep 한 분이 지연/누락돼도 16:00~16:02 사이면 발송(멱등)
      {
        name: "로컬 16:01(grace 안) Win-back",
        at: "2024-01-16T07:01:00Z",
        key: "winback",
        calls: 1,
      },
      { name: "로컬 15:59 Win-back 없음", at: "2024-01-16T06:59:00Z", key: "winback", calls: 0 },
      {
        name: "로컬 16:03(grace 경계) Win-back 없음",
        at: "2024-01-16T07:03:00Z",
        key: "winback",
        calls: 0,
      },
      { name: "로컬 15:00 넛지 추천", at: "2024-01-16T06:00:00Z", key: "nudgeSuggest", calls: 1 },
      {
        name: "월요일 11:30 주간 리포트",
        at: "2024-01-15T02:30:00Z",
        key: "weeklyReport",
        calls: 1,
      },
      {
        name: "월요일 11:29 주간 리포트 없음",
        at: "2024-01-15T02:29:00Z",
        key: "weeklyReport",
        calls: 0,
      },
      {
        name: "화요일 주간 리포트 없음",
        at: "2024-01-16T02:30:00Z",
        key: "weeklyReport",
        calls: 0,
      },
      {
        name: "매월 1일 11:30 월간 리포트",
        at: "2024-02-01T02:30:00Z",
        key: "monthlyReport",
        calls: 1,
      },
      {
        name: "매월 1일 11:29 월간 리포트 없음",
        at: "2024-02-01T02:29:00Z",
        key: "monthlyReport",
        calls: 0,
      },
      {
        name: "15일 월간 리포트 없음",
        at: "2024-01-15T02:30:00Z",
        key: "monthlyReport",
        calls: 0,
      },
      { name: "로컬 12:30 점심 넛지", at: "2024-01-16T03:30:00Z", key: "lunchNudge", calls: 1 },
      {
        name: "로컬 20:15 스트릭 위기",
        at: "2024-01-16T11:15:00Z",
        key: "streakAtRisk",
        calls: 1,
      },
    ] as const)("$name", async ({ at, key, calls }) => {
      // Given
      const { dueReminders, senders } = createHarness();

      // When
      await dueReminders.execute(seoulAt(at));

      // Then
      expect(senders[key].contexts).toHaveLength(calls);
    });

    it("매월 1일이 월요일이면 월간 리포트가 주간 리포트를 대체한다", async () => {
      // Given
      const { dueReminders, senders } = createHarness();

      // When
      // 2024-04-01 월요일 KST 11:30
      await dueReminders.execute(seoulAt("2024-04-01T02:30:00Z"));

      // Then
      expect(senders.monthlyReport.contexts).toHaveLength(1);
      expect(senders.weeklyReport.contexts).toHaveLength(0);
      expect(senders.weeklyAchievement.contexts).toHaveLength(1);
    });

    it("온보딩은 로컬 10:30에만 실행한다", async () => {
      // Given
      const { dueReminders, senders } = createHarness();

      // When
      await dueReminders.execute(seoulAt("2024-01-16T01:29:00Z"));
      await dueReminders.execute(seoulAt("2024-01-16T01:30:00Z"));

      // Then
      expect(senders.onboarding.contexts).toEqual([seoulAt("2024-01-16T01:30:00Z")]);
    });
  });

  it("앞 알림이 실패하면 그 묶음의 뒤 알림은 보내지 않고 오류를 던진다", async () => {
    // Given
    const { dueReminders, senders } = createHarness();
    senders.morningReminder.failures.push(new Error("아침 발행 실패"));

    // When
    const result = dueReminders.execute(seoulAt(EVENING));

    // Then
    await expect(result).rejects.toThrow("아침 발행 실패");
    expect(senders.eveningReminder.contexts).toEqual([]);
    expect(senders.weatherEvening.contexts).toEqual([]);
  });

  describe("친구 활동 요약 지연 job", () => {
    it("저녁 리마인더 발송 성공 시 Social Digest delayed job 등록", async () => {
      // Given
      const { dueReminders, senders, enqueuer } = createHarness();
      senders.eveningReminder.pages = [
        [
          { userId: TEST_CUID.USER_1, timezone: "Asia/Seoul" },
          { userId: TEST_CUID.USER_2, timezone: "Asia/Seoul" },
          { userId: TEST_CUID.USER_3, timezone: "Asia/Seoul" },
        ],
      ];

      // When
      await dueReminders.execute(seoulAt(EVENING));

      // Then
      expect(enqueuer.socialDigests).toEqual([
        {
          timezone: "Asia/Seoul",
          recipientUserIds: [TEST_CUID.USER_1, TEST_CUID.USER_2, TEST_CUID.USER_3],
        },
      ]);
    });

    it("묶어서 보낸 저녁 리마인더도 Social Digest는 시간대마다 같은 payload로 등록한다", async () => {
      // Given
      // 서울·도쿄 18:00이 한 묶음이다
      const { dueReminders, senders, enqueuer } = createHarness();
      senders.eveningReminder.pages = [
        [
          { userId: TEST_CUID.USER_1, timezone: "Asia/Seoul" },
          { userId: TEST_CUID.USER_2, timezone: "Asia/Tokyo" },
          { userId: TEST_CUID.USER_3, timezone: "Asia/Seoul" },
        ],
      ];

      // When
      await dueReminders.execute({
        ...seoulAt(EVENING),
        timezones: ["Asia/Seoul", "Asia/Tokyo"],
      });

      // Then
      expect(enqueuer.socialDigests).toEqual([
        { timezone: "Asia/Seoul", recipientUserIds: [TEST_CUID.USER_1, TEST_CUID.USER_3] },
        { timezone: "Asia/Tokyo", recipientUserIds: [TEST_CUID.USER_2] },
      ]);
    });

    it("저녁 리마인더가 중간 묶음에서 실패해도 먼저 보낸 묶음의 Social Digest는 등록한다", async () => {
      // Given
      const { dueReminders, senders, enqueuer } = createHarness();
      senders.eveningReminder.pages = [[{ userId: TEST_CUID.USER_1, timezone: "Asia/Seoul" }]];
      senders.eveningReminder.failWith = new Error("둘째 묶음 발행 실패");

      // When
      const result = dueReminders.execute(seoulAt(EVENING));

      // Then
      await expect(result).rejects.toThrow("둘째 묶음 발행 실패");
      expect(enqueuer.socialDigests).toEqual([
        { timezone: "Asia/Seoul", recipientUserIds: [TEST_CUID.USER_1] },
      ]);
    });

    it("저녁 리마인더 대상 없으면 Social Digest delayed job 미등록", async () => {
      // Given
      const { dueReminders, enqueuer } = createHarness();

      // When
      await dueReminders.execute(seoulAt(EVENING));

      // Then
      expect(enqueuer.socialDigests).toEqual([]);
    });
  });
});
