import { RecordingNotificationPublisher } from "#test/doubles/notification/recording-notification-publisher";
import { StubNotificationHistoryReader } from "#test/doubles/notification/stub-notification-history.reader";
import { StubScheduledReminderReader } from "#test/doubles/notification/stub-scheduled-reminder.reader";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { ImmediateUnitOfWork } from "#test/doubles/platform/immediate-unit-of-work";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";
import { TEST_CUID } from "#test/fixtures/identity/user-id.fixture";
import {
  createEveningReminderUserFixture,
  createTodoDayAgendaFixture,
} from "#test/fixtures/notification/reminder-recipient.fixture";
import { createTimezoneContextFixture } from "#test/fixtures/notification/timezone-context.fixture";

import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import {
  type EveningReminderRecipient,
  SendEveningReminderUseCase,
} from "./send-evening-reminder.use-case.js";

const translator = await createTestMessageTranslator();

describe("SendEveningReminderUseCase — 저녁 리마인더 전략", () => {
  let reader: StubScheduledReminderReader;
  let publisher: RecordingNotificationPublisher;
  let history: StubNotificationHistoryReader;
  let strategy: SendEveningReminderUseCase;
  let sentPages: (readonly EveningReminderRecipient[])[];

  const makeTimezoneContext = (overrides: Partial<TimezoneContext> = {}): TimezoneContext =>
    createTimezoneContextFixture({ date: "2024-01-16", localHour: 18, ...overrides });

  const doneDay = (totalCount: number) => createTodoDayAgendaFixture({ totalCount });

  const onPageSent = async (recipients: readonly EveningReminderRecipient[]) => {
    sentPages.push(recipients);
  };

  const sent = () => publisher.published.map(({ data }) => data);

  beforeEach(() => {
    sentPages = [];
    reader = new StubScheduledReminderReader();
    publisher = new RecordingNotificationPublisher();
    history = new StubNotificationHistoryReader();
    strategy = new SendEveningReminderUseCase({
      translator,
      reader,
      notificationPublisher: publisher.batch,
      notificationHistoryReader: history,
      unitOfWork: new ImmediateUnitOfWork(),
      // 서울 2024-01-16 18:00
      clock: new FixedClock(Temporal.Instant.from("2024-01-16T09:00:00Z")),
      logger: new SilentLogger(),
    });
  });

  it("프리미엄 사용자에게 고른 시각에 저녁 리마인더를 발송하고 무료 사용자는 조회하지 않는다", async () => {
    // Given
    const timezoneContext = makeTimezoneContext({ localHour: 20, localMinute: 30 });
    reader.premiumEveningUsers = [createEveningReminderUserFixture({ id: TEST_CUID.USER_1 })];
    reader.freeEveningUsers = [createEveningReminderUserFixture({ id: TEST_CUID.USER_2 })];

    // When
    const result = await strategy.execute(timezoneContext, onPageSent);

    // Then
    expect(result).toEqual({ sent: 1 });
    expect(sentPages).toEqual([[{ userId: TEST_CUID.USER_1, timezone: "Asia/Seoul" }]]);
    expect(reader.queries).toEqual([
      {
        method: "listPremiumEveningReminderUsers",
        params: expect.objectContaining({
          timezones: ["Asia/Seoul"],
          times: [{ hour: 20, minute: 30 }],
        }),
      },
    ]);
    expect(sent()).toEqual([
      expect.objectContaining({
        userId: TEST_CUID.USER_1,
        type: "EVENING_REMINDER",
        notificationDate: timezoneContext.today,
      }),
    ]);
  });

  it("무료 사용자에게는 19:00에 저녁 리마인더를 발송한다", async () => {
    // Given
    const timezoneContext = makeTimezoneContext({ localHour: 19, localMinute: 0 });
    reader.freeEveningUsers = [createEveningReminderUserFixture({ id: TEST_CUID.USER_2 })];

    // When
    const result = await strategy.execute(timezoneContext, onPageSent);

    // Then
    expect(result).toEqual({ sent: 1 });
    expect(sentPages).toEqual([[{ userId: TEST_CUID.USER_2, timezone: "Asia/Seoul" }]]);
    expect(reader.queriedMethods()).toEqual([
      "listPremiumEveningReminderUsers",
      "listFreeEveningReminderUsers",
    ]);
  });

  it("특정 사용자만 다시 보는 catch-up에서는 19:00이어도 무료 사용자를 조회하지 않는다", async () => {
    // Given
    const timezoneContext = makeTimezoneContext({
      localHour: 19,
      localMinute: 0,
      userId: TEST_CUID.USER_1,
    });
    reader.freeEveningUsers = [createEveningReminderUserFixture({ id: TEST_CUID.USER_2 })];

    // When
    const result = await strategy.execute(timezoneContext, onPageSent);

    // Then
    expect(result).toEqual({ sent: 0 });
    expect(reader.queriedMethods()).toEqual(["listPremiumEveningReminderUsers"]);
  });

  it("어제 완료하고 오늘도 전체 완료한 사용자는 이어진 연속 기록으로 문구를 받는다", async () => {
    // Given
    // 어제(2024-01-15)까지 6일 연속 → 오늘 완료로 7일
    reader.premiumEveningUsers = [
      createEveningReminderUserFixture({
        today: doneDay(2),
        preference: {
          currentStreak: 6,
          lastCompletedDate: Temporal.PlainDate.from("2024-01-15"),
        },
      }),
    ];

    // When
    await strategy.execute(makeTimezoneContext());

    // Then
    expect(sent()[0]).toMatchObject({
      title: "일주일 내내 모두 끝냈어요",
      campaignKey: SCHEDULER_CAMPAIGN_KEY.EVENING_REMINDER,
      variantId: `${SCHEDULER_CAMPAIGN_KEY.EVENING_REMINDER}.evening.streak_7.default`,
    });
  });

  it("다 끝낸 사용자에게 내일 첫 일정을 고른 시간 표기와 저장한 언어로 알린다", async () => {
    // Given
    const today = doneDay(2);
    const tomorrow = createTodoDayAgendaFixture({
      totalCount: 1,
      openCount: 1,
      nextTimed: { title: "Walk", localTime: "15:00" },
      firstOpenTitle: "Walk",
    });
    reader.premiumEveningUsers = [
      createEveningReminderUserFixture({ id: TEST_CUID.USER_1, today, tomorrow }),
      createEveningReminderUserFixture({
        id: TEST_CUID.USER_2,
        // 지원하지 않는 언어는 영어로 보낸다
        preference: { locale: "fr", timeFormat: "TWENTY_FOUR_HOUR" },
        today,
        tomorrow,
      }),
    ];

    // When
    await strategy.execute(makeTimezoneContext());

    // Then
    expect(sent().map(({ body }) => body)).toEqual([
      "내일은 오후 3시 ‘Walk’부터 시작해요",
      "Tomorrow: “Walk” at 15:00",
    ]);
  });

  it("연속 위기 알림을 이미 받은 날에는 연속 기록 대신 남은 수를 말한다", async () => {
    // Given
    const timezoneContext = makeTimezoneContext({ localHour: 20, localMinute: 30 });
    const preference = {
      currentStreak: 5,
      lastCompletedDate: Temporal.PlainDate.from("2024-01-15"),
    };
    reader.premiumEveningUsers = [
      createEveningReminderUserFixture({ id: TEST_CUID.USER_1, preference }),
      createEveningReminderUserFixture({ id: TEST_CUID.USER_2, preference }),
    ];
    history.notified("STREAK_AT_RISK", [TEST_CUID.USER_1], timezoneContext.today);

    // When
    await strategy.execute(timezoneContext);

    // Then
    expect(sent().map(({ userId, copyKey }) => [userId, copyKey])).toEqual([
      [TEST_CUID.USER_1, expect.stringContaining("EVENING_PARTIAL")],
      [TEST_CUID.USER_2, expect.stringContaining("EVENING_STREAK_RISK_PARTIAL")],
    ]);
  });

  it.each([
    { name: "보내기 20분 전에 앱을 쓴", lastActiveAt: "2024-01-16T08:40:00Z" },
    { name: "마지막 활동 뒤 8일째인", lastActiveAt: "2024-01-08T03:00:00Z" },
  ])("$name 사용자에게는 보내지 않는다", async ({ lastActiveAt }) => {
    // Given
    reader.premiumEveningUsers = [
      createEveningReminderUserFixture({ lastActiveAt: Temporal.Instant.from(lastActiveAt) }),
    ];

    // When
    const result = await strategy.execute(makeTimezoneContext(), onPageSent);

    // Then
    // 8일째인 사람을 읽지 않도록 서울 현지 01-09 자정부터 읽는다
    expect(reader.queries[0]?.params).toMatchObject({
      lastUse: { since: Temporal.Instant.from("2024-01-08T15:00:00Z") },
    });
    expect(result).toEqual({ sent: 0 });
    expect(sentPages).toEqual([]);
  });

  it("오늘 이미 저녁 리마인더를 받은 사용자를 제외한다", async () => {
    // Given
    const timezoneContext = makeTimezoneContext();
    reader.premiumEveningUsers = [
      createEveningReminderUserFixture({ id: TEST_CUID.USER_1 }),
      createEveningReminderUserFixture({ id: TEST_CUID.USER_2 }),
    ];
    history.notified("EVENING_REMINDER", [TEST_CUID.USER_1], timezoneContext.today);
    history.notified("MORNING_REMINDER", [TEST_CUID.USER_2], timezoneContext.today);

    // When
    const result = await strategy.execute(timezoneContext, onPageSent);

    // Then
    expect(result).toEqual({ sent: 1 });
    expect(sentPages).toEqual([[{ userId: TEST_CUID.USER_2, timezone: "Asia/Seoul" }]]);
    expect(sent().map(({ userId }) => userId)).toEqual([TEST_CUID.USER_2]);
  });

  it("대상이 없으면 발송하지 않는다", async () => {
    // Given
    const timezoneContext = makeTimezoneContext();

    // When
    const result = await strategy.execute(timezoneContext, onPageSent);

    // Then
    expect(result).toEqual({ sent: 0 });
    expect(publisher.published).toEqual([]);
  });

  it("둘째 묶음의 발행이 실패해도 먼저 보낸 묶음은 이미 알렸다", async () => {
    // Given
    // 19:00에는 유료 묶음 다음에 무료 묶음을 보낸다
    const timezoneContext = makeTimezoneContext({ localHour: 19, localMinute: 0 });
    reader.premiumEveningUsers = [createEveningReminderUserFixture({ id: TEST_CUID.USER_1 })];
    reader.freeEveningUsers = [createEveningReminderUserFixture({ id: TEST_CUID.USER_2 })];
    const failure = new Error("발행 실패");

    // When
    const result = strategy.execute(timezoneContext, async (recipients) => {
      sentPages.push(recipients);
      publisher.failWith = failure;
    });

    // Then
    await expect(result).rejects.toBe(failure);
    expect(sentPages).toEqual([[{ userId: TEST_CUID.USER_1, timezone: "Asia/Seoul" }]]);
  });
});
