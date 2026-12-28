import { InMemoryNotificationDeduplication } from "#test/doubles/notification/in-memory-notification-deduplication";
import { InMemoryNotificationRepository } from "#test/doubles/notification/in-memory-notification.repository";
import { InMemorySchedulerPreferenceReader } from "#test/doubles/notification/in-memory-scheduler-preference.reader";
import { RecordingNotificationPublisher } from "#test/doubles/notification/recording-notification-publisher";
import { StubNotificationHistoryReader } from "#test/doubles/notification/stub-notification-history.reader";
import { StubReEngagementReader } from "#test/doubles/notification/stub-re-engagement.reader";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";
import { createReminderRecipientFixture } from "#test/fixtures/notification/reminder-recipient.fixture";
import { createTimezoneContextFixture } from "#test/fixtures/notification/timezone-context.fixture";

import { CachedNotificationHistoryAdapter } from "../../../notifications/infrastructure/adapters/cached-notification-history.adapter.js";
import { createWinbackNotificationMessage } from "../../../shared/application/messages/system-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import { SendWinbackUseCase } from "./send-winback.use-case.js";

const translator = await createTestMessageTranslator();

describe("SendWinbackUseCase — 윈백 전략", () => {
  let reader: StubReEngagementReader;
  let preferences: InMemorySchedulerPreferenceReader;
  let publisher: RecordingNotificationPublisher;
  let history: StubNotificationHistoryReader;
  let strategy: SendWinbackUseCase;

  const timezoneContext = createTimezoneContextFixture({ date: "2024-01-16", localHour: 12 });
  const sent = () => publisher.published.map(({ data }) => data);

  beforeEach(() => {
    reader = new StubReEngagementReader();
    preferences = new InMemorySchedulerPreferenceReader();
    publisher = new RecordingNotificationPublisher();
    history = new StubNotificationHistoryReader();
    strategy = new SendWinbackUseCase({
      translator,
      reader,
      preferenceReader: preferences,
      notificationPublisher: publisher.batch,
      notificationHistoryReader: history,
      logger: new SilentLogger(),
    });
  });

  it("14~30일 미접속 구간으로 대상을 조회한다", async () => {
    // When
    await strategy.execute(timezoneContext);

    // Then
    expect(reader.queries).toEqual([
      {
        method: "listWinbackUsers",
        params: {
          timezones: ["Asia/Seoul"],
          // 서울 현지 2023-12-17 자정부터 2024-01-03 자정까지
          lastUse: {
            since: Temporal.Instant.from("2023-12-16T15:00:00Z"),
            until: Temporal.Instant.from("2024-01-02T15:00:00Z"),
          },
        },
      },
    ]);
  });

  it.each([
    { lastActive: "2024-01-02", inactiveDays: 14, stage: "day14" },
    { lastActive: "2023-12-18", inactiveDays: 29, stage: "day14" },
    { lastActive: "2023-12-17", inactiveDays: 30, stage: "day30" },
  ] as const)(
    "[$inactiveDays]일 미접속 사용자에게 $stage 단계 Win-back을 보낸다",
    async ({ lastActive, stage }) => {
      // Given
      reader.winbackUsers = [
        createReminderRecipientFixture({
          id: "user-1",
          lastActiveAt: Temporal.Instant.from(`${lastActive}T00:00:00Z`),
        }),
      ];

      // When
      const result = await strategy.execute(timezoneContext);

      // Then
      expect(result).toEqual({ sent: 1 });
      const expected = createWinbackNotificationMessage({
        translator,
        stage,
        locale: "ko",
        variantContext: {
          campaignKey: `${SCHEDULER_CAMPAIGN_KEY.WINBACK}.${stage}`,
          recipientId: "user-1",
          occurrenceKey: "2024-01-16",
        },
      });
      expect(sent()).toEqual([
        expect.objectContaining({
          userId: "user-1",
          type: "WINBACK",
          purpose: "ENGAGEMENT",
          title: expected.title,
          body: expected.body,
          campaignKey: SCHEDULER_CAMPAIGN_KEY.WINBACK,
          variantId: expected.variantId,
          metadata: { stage },
        }),
      ]);
    },
  );

  it("저장한 언어로 보내고 지원하지 않는 언어는 영어로 보낸다", async () => {
    // Given
    reader.winbackUsers = [
      createReminderRecipientFixture({
        id: "user-1",
        lastActiveAt: Temporal.Instant.from("2024-01-02T00:00:00Z"),
      }),
    ];
    await preferences.givenPreference({ timezone: "Asia/Seoul", locale: "fr" }, "user-1");

    // When
    await strategy.execute(timezoneContext);

    // Then
    const expected = createWinbackNotificationMessage({
      translator,
      stage: "day14",
      locale: "en",
      variantContext: {
        campaignKey: `${SCHEDULER_CAMPAIGN_KEY.WINBACK}.day14`,
        recipientId: "user-1",
        occurrenceKey: "2024-01-16",
      },
    });
    expect(sent()[0]).toMatchObject({ title: expected.title, body: expected.body });
  });

  it("여러 사용자의 마지막 활동 뒤 단계 알림을 한 번에 보고 이미 같은 단계를 받은 사용자만 뺀다", async () => {
    // Given
    reader.winbackUsers = [
      createReminderRecipientFixture({
        id: "user-1",
        lastActiveAt: Temporal.Instant.from("2024-01-02T00:00:00Z"),
      }),
      createReminderRecipientFixture({
        id: "user-2",
        lastActiveAt: Temporal.Instant.from("2024-01-02T00:00:00Z"),
      }),
      createReminderRecipientFixture({
        id: "user-3",
        lastActiveAt: Temporal.Instant.from("2023-12-17T00:00:00Z"),
      }),
    ];
    history.winbackSent({
      userId: "user-1",
      stage: "day14",
      createdAt: Temporal.Instant.from("2024-01-15T07:00:00Z"),
    });
    history.winbackSent({
      userId: "user-3",
      stage: "day14",
      createdAt: Temporal.Instant.from("2024-01-01T07:00:00Z"),
    });

    // When
    const result = await strategy.execute(timezoneContext);

    // Then
    expect(result).toEqual({ sent: 2 });
    expect(history.winbackStageQueries).toHaveLength(1);
    expect(sent().map(({ userId, metadata }) => [userId, metadata])).toEqual([
      ["user-2", { stage: "day14" }],
      ["user-3", { stage: "day30" }],
    ]);
  });

  it("이미 같은 단계를 보낸 사용자는 건너뛴다", async () => {
    // Given
    reader.winbackUsers = [
      createReminderRecipientFixture({
        id: "user-1",
        lastActiveAt: Temporal.Instant.from("2024-01-02T00:00:00Z"),
      }),
    ];
    history.winbackSent({
      userId: "user-1",
      stage: "day14",
      createdAt: Temporal.Instant.from("2024-01-15T07:00:00Z"),
    });

    // When
    const result = await strategy.execute(timezoneContext);

    // Then
    expect(result).toEqual({ sent: 0 });
    expect(publisher.published).toEqual([]);
  });

  it("마지막 활동 전에 받은 같은 단계는 세지 않아 다시 쉬기 시작하면 그 단계를 다시 보낸다", async () => {
    // Given
    reader.winbackUsers = [
      createReminderRecipientFixture({
        id: "user-1",
        lastActiveAt: Temporal.Instant.from("2024-01-02T00:00:00Z"),
      }),
    ];
    history.winbackSent({
      userId: "user-1",
      stage: "day14",
      createdAt: Temporal.Instant.from("2023-12-20T07:00:00Z"),
    });

    // When
    const result = await strategy.execute(timezoneContext);

    // Then
    expect(result).toEqual({ sent: 1 });
    expect(sent()[0]?.metadata).toEqual({ stage: "day14" });
  });

  it("다시 시작해 메모리가 비어도 알림 행으로 이미 보낸 단계를 알아 다음 날 다시 보내지 않는다", async () => {
    // Given
    const notifications = new InMemoryNotificationRepository(
      [],
      () => new Date("2024-01-16T07:00:00Z"),
    );
    const startProcess = () =>
      new SendWinbackUseCase({
        translator,
        reader,
        preferenceReader: preferences,
        notificationPublisher: {
          execute: async (items) => ({
            count: (await notifications.createManyNotificationsAndReturn(items)).length,
          }),
        },
        notificationHistoryReader: new CachedNotificationHistoryAdapter({
          notificationDeduplication: new InMemoryNotificationDeduplication(),
          databaseReader: notifications,
          logger: new SilentLogger(),
        }),
        logger: new SilentLogger(),
      });
    reader.winbackUsers = [
      createReminderRecipientFixture({
        id: "user-1",
        lastActiveAt: Temporal.Instant.from("2024-01-02T00:00:00Z"),
      }),
    ];
    await startProcess().execute(timezoneContext);

    // When
    const afterRestart = await startProcess().execute(
      createTimezoneContextFixture({ date: "2024-01-17", localHour: 12 }),
    );

    // Then
    expect(afterRestart).toEqual({ sent: 0 });
    expect(notifications.rows().map((row) => row.metadata)).toEqual([{ stage: "day14" }]);
  });

  it("앱을 연 기록이 없는 사용자는 가입일부터 세고, 가입 뒤 받은 단계는 되풀이하지 않는다", async () => {
    // Given
    const joined = { lastActiveAt: null, createdAt: Temporal.Instant.from("2024-01-02T00:00:00Z") };
    reader.winbackUsers = [
      createReminderRecipientFixture({ ...joined, id: "user-1" }),
      createReminderRecipientFixture({ ...joined, id: "user-2" }),
    ];
    history.winbackSent({
      userId: "user-1",
      stage: "day14",
      createdAt: Temporal.Instant.from("2024-01-15T07:00:00Z"),
    });

    // When
    await strategy.execute(timezoneContext);

    // Then
    expect(sent().map(({ userId, metadata }) => [userId, metadata])).toEqual([
      ["user-2", { stage: "day14" }],
    ]);
  });

  it("오늘 이미 WINBACK을 받은 사용자는 제외한다", async () => {
    // Given
    reader.winbackUsers = [
      createReminderRecipientFixture({
        id: "user-1",
        lastActiveAt: Temporal.Instant.from("2024-01-02T00:00:00Z"),
      }),
    ];
    history.notified("WINBACK", ["user-1"], timezoneContext.today);

    // When
    const result = await strategy.execute(timezoneContext);

    // Then
    expect(result).toEqual({ sent: 0 });
    expect(publisher.published).toEqual([]);
  });

  it("대상이 없으면 발송하지 않는다", async () => {
    // When
    const result = await strategy.execute(timezoneContext);

    // Then
    expect(result).toEqual({ sent: 0 });
    expect(publisher.published).toEqual([]);
  });
});
