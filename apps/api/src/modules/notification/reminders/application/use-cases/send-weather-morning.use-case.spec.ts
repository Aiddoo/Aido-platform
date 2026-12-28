import type { ReminderWeatherReport } from "#api/modules/notification/reminders/application/ports/reminder-weather-report.reader.port";
import { ReadWeatherReportUseCase } from "#api/modules/weather/weather-reports/application/use-cases/read-weather-report.use-case";
import { ReadWeatherReportsUseCase } from "#api/modules/weather/weather-reports/application/use-cases/read-weather-reports.use-case";
import { WeatherReportCache } from "#api/modules/weather/weather-reports/infrastructure/cache/weather-report.cache";
import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { instantFromDate } from "#api/shared/domain/time/instant";
import { RecordingNotificationPublisher } from "#test/doubles/notification/recording-notification-publisher";
import { StubNotificationHistoryReader } from "#test/doubles/notification/stub-notification-history.reader";
import { StubReminderWeatherReportReader } from "#test/doubles/notification/stub-reminder-weather-report.reader";
import { StubWeatherBriefingTodoReader } from "#test/doubles/notification/stub-weather-briefing-todo.reader";
import { StubWeatherReminderReader } from "#test/doubles/notification/stub-weather-reminder.reader";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";
import { StubTimezoneResolver } from "#test/doubles/weather/stub-timezone-resolver";
import { StubWeatherProviderBudget } from "#test/doubles/weather/stub-weather-provider-budget";
import { StubWeatherReportProvider } from "#test/doubles/weather/stub-weather-report-provider";
import { createReminderRecipientFixture } from "#test/fixtures/notification/reminder-recipient.fixture";
import { createWeatherReportFixture } from "#test/fixtures/weather/weather-report.fixture";

import {
  type TimezoneContext,
  timezoneContextAt,
} from "../../domain/local-clock.domain-service.js";
import type { ReminderWeatherReportReaderPort } from "../ports/reminder-weather-report.reader.port.js";
import { SendWeatherLocationNoticeUseCase } from "./send-weather-location-notice.use-case.js";
import { SendWeatherMorningUseCase } from "./send-weather-morning.use-case.js";

const translator = await createTestMessageTranslator();

const HOUR_MS = 60 * 60_000;
/** 서울 2026-11-02 07:00 */
const NOW = new Date("2026-11-01T22:00:00.000Z");
const SEOUL = { latitude: 37.5665, longitude: 126.978 };
/** 어제 앱을 쓴 사람 */
const RECIPIENT = createReminderRecipientFixture({
  lastActiveAt: Temporal.Instant.from("2026-11-01T03:00:00Z"),
});
const TOKYO = { latitude: 35.6762, longitude: 139.6503 };

const timezoneContext = (overrides: Partial<TimezoneContext> = {}): TimezoneContext => ({
  timezones: ["Asia/Seoul"],
  localHour: 7,
  localMinute: 0,
  reminderTimes: [{ hour: 7, minute: 0 }],
  dayOfWeek: 1,
  today: Temporal.PlainDate.from("2026-11-02"),
  tomorrow: Temporal.PlainDate.from("2026-11-03"),
  ...overrides,
});

const atKst = (hour: number) => new Date(NOW.getTime() + (hour - 7) * HOUR_MS);

/** 서울 07시 기준 맑은 리포트. 한 시각만 바꿀 수 있다 */
function seoulReport(
  change?: {
    readonly hour: number;
    readonly precipitationChance?: number;
    readonly apparentTemperature?: number;
  },
  timezone = "Asia/Seoul",
): ReminderWeatherReport {
  const report = createWeatherReportFixture({ fetchedAt: instantFromDate(NOW) });
  return {
    timezone,
    report: {
      daily: report.daily.map((day, index) => ({
        ...day,
        date: index === 0 ? Temporal.PlainDate.from("2026-11-02") : day.date,
      })),
      hourly: report.hourly.map((hour) =>
        change != null && hour.startsAt.epochMilliseconds === atKst(change.hour).getTime()
          ? { ...hour, ...change }
          : hour,
      ),
    },
  };
}

describe("SendWeatherMorningUseCase — 아침 날씨 알림", () => {
  let reader: StubWeatherReminderReader;
  let todoReader: StubWeatherBriefingTodoReader;
  let publisher: RecordingNotificationPublisher;
  let history: StubNotificationHistoryReader;
  let weatherReports: StubReminderWeatherReportReader;
  let logger: SilentLogger;
  let strategy: SendWeatherMorningUseCase;

  const sent = () => publisher.published.map(({ data }) => data);

  beforeEach(() => {
    reader = new StubWeatherReminderReader();
    todoReader = new StubWeatherBriefingTodoReader();
    publisher = new RecordingNotificationPublisher();
    history = new StubNotificationHistoryReader();
    weatherReports = new StubReminderWeatherReportReader();
    logger = new SilentLogger();
    strategy = new SendWeatherMorningUseCase({
      translator,
      reader,
      todoReader,
      notificationPublisher: publisher.batch,
      notificationHistoryReader: history,
      locationNotice: new SendWeatherLocationNoticeUseCase({
        translator,
        notificationPublisher: publisher.batch,
        notificationHistoryReader: history,
      }),
      weatherReportReader: weatherReports,
      clock: new FixedClock(Temporal.Instant.fromEpochMilliseconds(NOW.getTime())),
      logger,
    });
  });

  it.each([
    {
      name: "뉴욕 봄 틈 2027-03-14 02:30은 틈 뒤 첫 분",
      timezone: "America/New_York",
      time: { hour: 2, minute: 30 },
      minutes: ["2027-03-14T07:00:00Z"],
    },
    {
      name: "런던 봄 틈 2027-03-28 01:30은 틈 뒤 첫 분",
      timezone: "Europe/London",
      time: { hour: 1, minute: 30 },
      minutes: ["2027-03-28T01:00:00Z"],
    },
    {
      name: "뉴욕 가을 겹침 2027-11-07 01:30은 앞의 것만",
      timezone: "America/New_York",
      time: { hour: 1, minute: 30 },
      minutes: ["2027-11-07T05:30:00Z", "2027-11-07T06:30:00Z"],
    },
    {
      name: "런던 가을 겹침 2027-10-31 01:30은 앞의 것만",
      timezone: "Europe/London",
      time: { hour: 1, minute: 30 },
      minutes: ["2027-10-31T00:30:00Z", "2027-10-31T01:30:00Z"],
    },
  ])("[$name]에 설정 시각을 한 번만 조회한다", async ({ timezone, time, minutes }) => {
    // When
    for (const minute of minutes) {
      await strategy.execute(timezoneContextAt(Temporal.Instant.from(minute), timezone));
    }

    // Then
    expect(
      reader.userParams.map(({ times }) =>
        times.some(({ hour, minute }) => hour === time.hour && minute === time.minute),
      ),
    ).toEqual([true]);
  });

  it("대상이 없으면 날씨를 조회하지 않고 보내지 않는다", async () => {
    // When
    const result = await strategy.execute(timezoneContext());
    // Then
    expect(result).toEqual({ sent: 0 });
    expect(weatherReports.requests).toEqual([]);
  });

  it("해외 위치 사용자도 격자 없이 좌표로 날씨 알림을 받는다", async () => {
    // Given
    reader.usersWithLocation = [
      {
        ...RECIPIENT,
        id: "abroad",
        timezone: "Asia/Seoul",
        preference: { locale: "en", timeFormat: "TWELVE_HOUR" },
        location: TOKYO,
      },
    ];
    weatherReports.reports.set("abroad", seoulReport(undefined, "Asia/Tokyo"));
    // When
    const result = await strategy.execute(timezoneContext());
    // Then
    expect(result).toEqual({ sent: 1 });
    expect(weatherReports.requests[0]).toEqual([{ key: "abroad", ...TOKYO, language: "en" }]);
    expect(sent()[0]).toMatchObject({
      userId: "abroad",
      type: "WEATHER_MORNING",
      title: "Partly cloudy today, 8–16°C",
      variantId: "weather_morning_v5.weather.morning.summary.default",
    });
  });

  it("묶음으로 보내도 할 일 조회와 문구 시각은 사용자 행의 시간대를 쓴다", async () => {
    // Given
    // 서울 묶음 안의 상하이 사용자, 서울 15시(상하이 14시) 할 일에 강수 확률 70%
    reader.usersWithLocation = [
      {
        ...RECIPIENT,
        id: "seoul",
        timezone: "Asia/Seoul",
        preference: { locale: "ko", timeFormat: "TWELVE_HOUR" },
        location: SEOUL,
      },
      {
        ...RECIPIENT,
        id: "shanghai",
        timezone: "Asia/Shanghai",
        preference: { locale: "ko", timeFormat: "TWELVE_HOUR" },
        location: SEOUL,
      },
    ];
    todoReader.todos = [
      { id: 12, userId: "shanghai", title: "한강 산책", scheduledTime: atKst(15) },
    ];
    weatherReports.reports.set("seoul", seoulReport());
    weatherReports.reports.set("shanghai", seoulReport({ hour: 15, precipitationChance: 70 }));
    // When
    await strategy.execute(timezoneContext());
    // Then
    expect(todoReader.queries.map(({ timezone, userIds }) => [timezone, userIds])).toEqual([
      ["Asia/Seoul", [UserId.reconstitute("seoul")]],
      ["Asia/Shanghai", [UserId.reconstitute("shanghai")]],
    ]);
    expect(sent().find(({ userId }) => userId === "shanghai")).toMatchObject({
      title: "오후 2시 ‘한강 산책’ 때 비 소식이 있어요",
    });
  });

  it("오늘 할 일이 비와 겹치면 그 할 일과 옮기기 링크를 보낸다", async () => {
    // Given
    reader.usersWithLocation = [
      {
        ...RECIPIENT,
        id: "u1",
        timezone: "Asia/Seoul",
        preference: { locale: "ko", timeFormat: "TWELVE_HOUR" },
        location: SEOUL,
      },
    ];
    todoReader.todos = [{ id: 12, userId: "u1", title: "한강 산책", scheduledTime: atKst(15) }];
    weatherReports.reports.set("u1", seoulReport({ hour: 15, precipitationChance: 70 }));
    // When
    await strategy.execute(timezoneContext());
    // Then
    expect(sent()[0]).toMatchObject({
      title: "오후 3시 ‘한강 산책’ 때 비 소식이 있어요",
      body: "비 올 확률 70%예요. 시간을 옮겨볼까요?",
      action: { type: "DEEP_LINK", url: "/weather/reschedule?todoIds=12&reason=rain" },
    });
    expect(todoReader.queries[0]).toEqual({
      userIds: [UserId.reconstitute("u1")],
      date: Temporal.PlainDate.from("2026-11-02"),
      timezone: "Asia/Seoul",
      from: Temporal.Instant.from(NOW.toISOString()),
      until: Temporal.Instant.from("2026-11-02T15:00:00.000Z"),
    });
  });

  it("저장된 UTC 사용자는 서울 묶음의 오늘·자정으로 할 일을 고르고 벽시계는 UTC로 읽는다", async () => {
    // Given
    reader.usersWithLocation = [
      {
        ...RECIPIENT,
        id: "utc",
        timezone: "UTC",
        preference: { locale: "ko", timeFormat: "TWELVE_HOUR" },
        location: SEOUL,
      },
    ];
    weatherReports.reports.set("utc", seoulReport());
    // When
    await strategy.execute(timezoneContext({ timezones: ["Asia/Seoul", "UTC"] }));
    // Then
    expect(todoReader.queries[0]).toMatchObject({
      date: Temporal.PlainDate.from("2026-11-02"),
      timezone: "UTC",
      until: Temporal.Instant.from("2026-11-02T15:00:00.000Z"),
    });
  });

  it("저장된 UTC 사용자도 서울 아침 묶음에서 서울 15시 비를 오늘 오후 3시 비로 받는다", async () => {
    // Given
    reader.usersWithLocation = [
      {
        ...RECIPIENT,
        id: "utc",
        timezone: "UTC",
        preference: { locale: "ko", timeFormat: "TWELVE_HOUR" },
        location: SEOUL,
      },
    ];
    weatherReports.reports.set("utc", seoulReport({ hour: 15, precipitationChance: 70 }));
    // When
    await strategy.execute(timezoneContext({ timezones: ["Asia/Seoul", "UTC"] }));
    // Then
    expect(sent()[0]).toMatchObject({ title: "오늘 오후 3시부터 비 소식이 있어요" });
  });

  it("24시간 표기를 고른 영어 사용자는 할 일 시각을 15:00으로 받는다", async () => {
    // Given
    reader.usersWithLocation = [
      {
        ...RECIPIENT,
        id: "u1",
        timezone: "Asia/Seoul",
        preference: { locale: "en", timeFormat: "TWENTY_FOUR_HOUR" },
        location: SEOUL,
      },
    ];
    todoReader.todos = [{ id: 12, userId: "u1", title: "Walk", scheduledTime: atKst(15) }];
    weatherReports.reports.set("u1", seoulReport({ hour: 15, precipitationChance: 70 }));
    // When
    await strategy.execute(timezoneContext());
    // Then
    expect(sent()[0]).toMatchObject({ title: "Rain likely around “Walk” at 15:00" });
  });

  it("오늘 할 일이 낮 더위와 겹치면 체감 온도와 더위 옮기기 링크를 보낸다", async () => {
    // Given
    reader.usersWithLocation = [
      {
        ...RECIPIENT,
        id: "u1",
        timezone: "Asia/Seoul",
        preference: { locale: "ko", timeFormat: "TWELVE_HOUR" },
        location: SEOUL,
      },
    ];
    todoReader.todos = [{ id: 7, userId: "u1", title: "테니스", scheduledTime: atKst(13) }];
    weatherReports.reports.set("u1", seoulReport({ hour: 13, apparentTemperature: 34.6 }));
    // When
    await strategy.execute(timezoneContext());
    // Then
    expect(sent()[0]).toMatchObject({
      title: "오후 1시 ‘테니스’ 때 체감 35°C예요",
      action: { type: "DEEP_LINK", url: "/weather/reschedule?todoIds=7&reason=heat" },
    });
  });

  it("할 일이 없고 비 소식도 없으면 v2 일별 예보로 요약하고 링크 없이 날씨 화면으로 보낸다", async () => {
    // Given
    reader.usersWithLocation = [
      {
        ...RECIPIENT,
        id: "u1",
        timezone: "Asia/Seoul",
        preference: { locale: "ko", timeFormat: "TWELVE_HOUR" },
        location: SEOUL,
      },
    ];
    weatherReports.reports.set("u1", seoulReport());
    // When
    await strategy.execute(timezoneContext());
    // Then
    const [notification] = sent();
    expect(notification).toMatchObject({
      title: "오늘은 구름 조금, 8~16°C예요",
      body: "비 올 확률은 20%예요",
    });
    expect(notification?.action).toBeUndefined();
  });

  it("예보를 받지 못한 사용자에게는 보내지 않고 몇 명인지 남긴다", async () => {
    // Given
    reader.usersWithLocation = [
      {
        ...RECIPIENT,
        id: "u1",
        timezone: "Asia/Seoul",
        preference: { locale: "ko", timeFormat: "TWELVE_HOUR" },
        location: SEOUL,
      },
    ];
    // When
    const result = await strategy.execute(timezoneContext());
    // Then
    expect(result).toEqual({ sent: 0 });
    expect(publisher.published).toEqual([]);
    expect(logger.messages).toContainEqual(
      expect.objectContaining({ weatherCount: 0, unavailableCount: 1, fallbackCount: 0 }),
    );
  });

  it.each([
    { days: 30, lastActiveAt: "2026-10-03T03:00:00Z", sentCount: 1 },
    { days: 31, lastActiveAt: "2026-10-02T03:00:00Z", sentCount: 0 },
  ])(
    "마지막 활동 뒤 [$days]일째인 사용자에게 [$sentCount]건을 보낸다",
    async ({ lastActiveAt, sentCount }) => {
      // Given
      reader.usersWithLocation = [
        {
          ...RECIPIENT,
          id: "u1",
          lastActiveAt: Temporal.Instant.from(lastActiveAt),
          preference: null,
          location: SEOUL,
        },
      ];
      weatherReports.reports.set("u1", seoulReport());
      // When
      const result = await strategy.execute(timezoneContext());
      // Then
      expect(result).toEqual({ sent: sentCount });
      expect(weatherReports.requests).toHaveLength(sentCount);
    },
  );

  it("오늘 이미 받은 사용자와 위치가 없는 사용자로는 날씨를 조회하지 않는다", async () => {
    // Given
    reader.usersWithLocation = [
      { ...RECIPIENT, id: "sent", timezone: "Asia/Seoul", preference: null, location: SEOUL },
    ];
    reader.fallbackUsers = [{ ...RECIPIENT, id: "no-location", preference: null }];
    history.notified("WEATHER_MORNING", ["sent"]);
    // When
    const result = await strategy.execute(timezoneContext());
    // Then
    expect(weatherReports.requests).toEqual([]);
    expect(todoReader.queries).toEqual([]);
    expect(result).toEqual({ sent: 1 });
    expect(sent()[0]).toMatchObject({
      userId: "no-location",
      title: "오늘 날씨도 알려드릴까요?",
    });
  });

  it("catch-up이면 그 사용자만 조회한다", async () => {
    // When
    await strategy.execute(timezoneContext({ userId: "user-specific" }));
    // Then
    expect(reader.userParams[0]).toMatchObject({
      userId: UserId.reconstitute("user-specific"),
      times: [{ hour: 7, minute: 0 }],
    });
  });
});

// 알림 경계(providers)와 같은 방식으로 weather 공개 포트를 잇는다
function weatherReportReaderAt(reader: ReadWeatherReportsUseCase): ReminderWeatherReportReaderPort {
  return { readReports: (requests, now) => reader.execute({ requests, now }) };
}

describe("SendWeatherMorningUseCase + weather v2 리포트 — 공급자 호출 예산", () => {
  let memory: InMemoryCacheStore;
  let provider: StubWeatherReportProvider;
  let reader: StubWeatherReminderReader;
  let todoReader: StubWeatherBriefingTodoReader;
  let publisher: RecordingNotificationPublisher;
  let clock: FixedClock;
  let strategy: SendWeatherMorningUseCase;

  // 날씨 칸 캐시(InMemoryCacheStore)의 만료도 UseCase와 같은 시계로 옮긴다
  beforeEach(() => {
    clock = new FixedClock(Temporal.Instant.fromEpochMilliseconds(NOW.getTime()));
    memory = new InMemoryCacheStore({
      defaultTtlMs: 60_000,
      maxItems: 100,
      nowMs: () => clock.now().epochMilliseconds,
    });
    provider = new StubWeatherReportProvider();
    provider.report = createWeatherReportFixture({ fetchedAt: instantFromDate(NOW) });
    reader = new StubWeatherReminderReader();
    todoReader = new StubWeatherBriefingTodoReader();
    publisher = new RecordingNotificationPublisher();
    strategy = new SendWeatherMorningUseCase({
      translator,
      reader,
      todoReader,
      notificationPublisher: publisher.batch,
      notificationHistoryReader: new StubNotificationHistoryReader(),
      locationNotice: new SendWeatherLocationNoticeUseCase({
        translator,
        notificationPublisher: publisher.batch,
        notificationHistoryReader: new StubNotificationHistoryReader(),
      }),
      weatherReportReader: weatherReportReaderAt(
        new ReadWeatherReportsUseCase({
          readWeatherReport: new ReadWeatherReportUseCase({
            weatherReportProvider: provider,
            weatherReportCache: new WeatherReportCache(
              memory,
              new FixedClock(Temporal.Instant.fromEpochMilliseconds(NOW.getTime())),
              new StubWeatherProviderBudget(),
            ),
            logger: new SilentLogger(),
          }),
          timezoneResolver: new StubTimezoneResolver(),
          logger: new SilentLogger(),
        }),
      ),
      clock,
      logger: new SilentLogger(),
    });
  });
  it("같은 칸의 사용자 30명에게 보내도 WeatherKit은 한 번만 부른다", async () => {
    // Given
    reader.usersWithLocation = Array.from({ length: 30 }, (_, index) => ({
      ...RECIPIENT,
      id: `user-${index}`,
      timezone: "Asia/Seoul",
      preference: { locale: index % 2 === 0 ? "ko" : "en", timeFormat: "TWELVE_HOUR" },
      location: SEOUL,
    }));
    // When
    const result = await strategy.execute(timezoneContext());
    // Then
    expect(result).toEqual({ sent: 30 });
    expect(provider.calls).toHaveLength(1);
  });

  it("캐시가 지난 뒤 공급자가 실패하면 마지막 스냅샷으로 보내고, 그것도 없으면 보내지 않는다", async () => {
    // Given
    // 서울은 7시에 한 번 받아 두고, 9시에 공급자 장애
    reader.usersWithLocation = [
      { ...RECIPIENT, id: "seoul", timezone: "Asia/Seoul", preference: null, location: SEOUL },
    ];
    await strategy.execute(timezoneContext());
    clock.advanceBy({ hours: 2 });
    provider.failure = new Error("weatherkit 503");
    reader.usersWithLocation = [
      { ...RECIPIENT, id: "seoul", timezone: "Asia/Seoul", preference: null, location: SEOUL },
      { ...RECIPIENT, id: "tokyo", timezone: "Asia/Seoul", preference: null, location: TOKYO },
    ];
    publisher.published.splice(0);
    // When
    await strategy.execute(timezoneContext({ localHour: 9 }));
    // Then
    const titles = new Map(publisher.published.map(({ data }) => [data.userId, data.title]));
    expect([...titles]).toEqual([["seoul", "오늘은 구름 조금, 8~16°C예요"]]);
  });

  it("알림 대상이 아니면 WeatherKit을 부르지 않는다", async () => {
    // Given
    reader.fallbackUsers = [{ ...RECIPIENT, id: "no-location", preference: null }];
    // When
    await strategy.execute(timezoneContext());
    // Then
    expect(provider.calls).toEqual([]);
  });
});
