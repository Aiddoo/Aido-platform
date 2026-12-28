import type { SupportedLocale } from "@aido/api/vocabulary";

import { InMemorySchedulerPreferenceReader } from "#test/doubles/notification/in-memory-scheduler-preference.reader";
import { RecordingNotificationPublisher } from "#test/doubles/notification/recording-notification-publisher";
import { StubNotificationHistoryReader } from "#test/doubles/notification/stub-notification-history.reader";
import { StubScheduledReminderReader } from "#test/doubles/notification/stub-scheduled-reminder.reader";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";
import { createReminderRecipientFixture } from "#test/fixtures/notification/reminder-recipient.fixture";
import { createTimezoneContextFixture } from "#test/fixtures/notification/timezone-context.fixture";

import { createLunchNudgeNotificationMessage } from "../../../shared/application/messages/scheduler-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import { SendLunchNudgeUseCase } from "./send-lunch-nudge.use-case.js";

const translator = await createTestMessageTranslator();

describe("SendLunchNudgeUseCase — 점심 찔러보기 전략", () => {
  let reader: StubScheduledReminderReader;
  let preferences: InMemorySchedulerPreferenceReader;
  let publisher: RecordingNotificationPublisher;
  let history: StubNotificationHistoryReader;
  let strategy: SendLunchNudgeUseCase;

  const timezoneContext = createTimezoneContextFixture({
    date: "2024-01-16",
    localHour: 12,
    localMinute: 30,
  });
  const sent = () => publisher.published.map(({ data }) => data);

  beforeEach(() => {
    reader = new StubScheduledReminderReader();
    preferences = new InMemorySchedulerPreferenceReader();
    publisher = new RecordingNotificationPublisher();
    history = new StubNotificationHistoryReader();
    strategy = new SendLunchNudgeUseCase({
      translator,
      reader,
      preferenceReader: preferences,
      notificationPublisher: publisher.batch,
      notificationHistoryReader: history,
      logger: new SilentLogger(),
    });
  });

  it("오늘 할 일이 있지만 하나도 끝내지 않은 사용자에게 점심 넛지를 발송한다", async () => {
    // Given
    reader.lunchNudgeUsers = [
      createReminderRecipientFixture({ id: "user-1" }),
      createReminderRecipientFixture({ id: "user-2" }),
    ];

    // When
    const result = await strategy.execute(timezoneContext);

    // Then
    expect(result).toEqual({ sent: 2 });
    expect(reader.queries).toEqual([
      {
        method: "listLunchNudgeUsers",
        params: {
          timezones: ["Asia/Seoul"],
          today: timezoneContext.today,
          tomorrow: timezoneContext.tomorrow,
          // 서울 현지 01-13 자정부터 01-16 자정까지. 오늘 앱을 연 사람은 읽지 않는다
          lastUse: {
            since: Temporal.Instant.from("2024-01-12T15:00:00Z"),
            until: Temporal.Instant.from("2024-01-15T15:00:00Z"),
          },
        },
      },
    ]);
    expect(sent()).toEqual([
      expect.objectContaining({ userId: "user-1", type: "LUNCH_NUDGE", purpose: "ENGAGEMENT" }),
      expect.objectContaining({ userId: "user-2", type: "LUNCH_NUDGE", purpose: "ENGAGEMENT" }),
    ]);
  });

  it("설정이 없으면 한국어, 있으면 저장한 언어의 점심 넛지 문구와 변형을 쓴다", async () => {
    // Given
    reader.lunchNudgeUsers = [
      createReminderRecipientFixture({ id: "user-1" }),
      createReminderRecipientFixture({ id: "user-2" }),
    ];
    await preferences.givenPreference({ timezone: "Asia/Seoul", locale: "en" }, "user-2");

    // When
    await strategy.execute(timezoneContext);

    // Then
    const expectedFor = (recipientId: string, locale: SupportedLocale) =>
      createLunchNudgeNotificationMessage({
        translator,
        locale,
        variantContext: {
          campaignKey: SCHEDULER_CAMPAIGN_KEY.LUNCH_NUDGE,
          recipientId,
          occurrenceKey: "2024-01-16",
        },
      });
    const korean = expectedFor("user-1", "ko");
    const english = expectedFor("user-2", "en");
    expect(sent()).toEqual([
      expect.objectContaining({
        title: korean.title,
        body: korean.body,
        campaignKey: SCHEDULER_CAMPAIGN_KEY.LUNCH_NUDGE,
        variantId: korean.variantId,
      }),
      expect.objectContaining({ title: english.title, body: english.body }),
    ]);
  });

  it.each([
    { name: "가입 뒤 7일째인 처음", createdAt: "2024-01-09T03:00:00Z" },
    { name: "마지막 활동 뒤 4일째인 뜸해짐", lastActiveAt: "2024-01-12T03:00:00Z" },
    { name: "오늘 이미 앱을 연", lastActiveAt: "2024-01-16T01:00:00Z" },
  ])("$name 사용자는 조회에 섞여 와도 보내지 않는다", async ({ createdAt, lastActiveAt }) => {
    // Given
    reader.lunchNudgeUsers = [
      createReminderRecipientFixture({
        ...(createdAt != null && { createdAt: Temporal.Instant.from(createdAt) }),
        ...(lastActiveAt != null && { lastActiveAt: Temporal.Instant.from(lastActiveAt) }),
      }),
    ];

    // When
    const result = await strategy.execute(timezoneContext);

    // Then
    expect(result).toEqual({ sent: 0 });
    expect(publisher.published).toEqual([]);
  });

  it("오늘 이미 점심 넛지를 받은 사용자를 제외한다", async () => {
    // Given
    reader.lunchNudgeUsers = [
      createReminderRecipientFixture({ id: "user-1" }),
      createReminderRecipientFixture({ id: "user-2" }),
    ];
    history.notified("LUNCH_NUDGE", ["user-1"], timezoneContext.today);

    // When
    const result = await strategy.execute(timezoneContext);

    // Then
    expect(result).toEqual({ sent: 1 });
    expect(sent().map(({ userId }) => userId)).toEqual(["user-2"]);
  });

  it("모든 사용자가 이미 받았으면 발송하지 않는다", async () => {
    // Given
    reader.lunchNudgeUsers = [createReminderRecipientFixture({ id: "user-1" })];
    history.notified("LUNCH_NUDGE", ["user-1"], timezoneContext.today);

    // When
    const result = await strategy.execute(timezoneContext);

    // Then
    expect(result).toEqual({ sent: 0 });
    expect(publisher.published).toEqual([]);
  });

  it("대상이 없으면 발송 이력도 조회하지 않는다", async () => {
    // When
    const result = await strategy.execute(timezoneContext);

    // Then
    expect(result).toEqual({ sent: 0 });
    expect(publisher.published).toEqual([]);
    expect(history.queries).toEqual([]);
  });
});
