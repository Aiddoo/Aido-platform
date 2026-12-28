import { RecordingNotificationPublisher } from "#test/doubles/notification/recording-notification-publisher";
import { StubNotificationHistoryReader } from "#test/doubles/notification/stub-notification-history.reader";
import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";
import { createReminderRecipientFixture } from "#test/fixtures/notification/reminder-recipient.fixture";

import { SendWeatherLocationNoticeUseCase } from "./send-weather-location-notice.use-case.js";

const translator = await createTestMessageTranslator();

const TODAY = Temporal.PlainDate.from("2026-11-02");

function unlocatedUser(id: string, overrides: { readonly lastActiveAt?: string } = {}) {
  const { lastActiveAt = "2026-11-01T03:00:00Z" } = overrides;
  return {
    ...createReminderRecipientFixture({ id, lastActiveAt: Temporal.Instant.from(lastActiveAt) }),
    preference: { locale: "ko" },
  };
}

describe("SendWeatherLocationNoticeUseCase — 날씨 위치 설정 안내", () => {
  let publisher: RecordingNotificationPublisher;
  let history: StubNotificationHistoryReader;
  let useCase: SendWeatherLocationNoticeUseCase;

  beforeEach(() => {
    publisher = new RecordingNotificationPublisher();
    history = new StubNotificationHistoryReader();
    useCase = new SendWeatherLocationNoticeUseCase({
      translator,
      notificationPublisher: publisher.batch,
      notificationHistoryReader: history,
    });
  });

  it.each([
    { type: "WEATHER_MORNING", templateKey: "weather.morning.fallback" },
    { type: "WEATHER_EVENING", templateKey: "weather.evening.fallback" },
  ] as const)("[$type]은 $templateKey 문구로 안내한다", async ({ type, templateKey }) => {
    // Given
    const users = [unlocatedUser("u1")];

    // When
    const sentCount = await useCase.execute({ users, type, today: TODAY });

    // Then
    expect(sentCount).toBe(1);
    expect(publisher.published).toEqual([
      {
        mode: "batch",
        data: expect.objectContaining({
          userId: "u1",
          type,
          notificationDate: TODAY,
          variantId: expect.stringContaining(templateKey),
        }),
      },
    ]);
  });

  it("오늘 이미 받은 사용자는 빼고 보낸 수에도 넣지 않는다", async () => {
    // Given
    history.notified("WEATHER_MORNING", ["u1"], TODAY);

    // When
    const sentCount = await useCase.execute({
      users: [unlocatedUser("u1"), unlocatedUser("u2")],
      type: "WEATHER_MORNING",
      today: TODAY,
    });

    // Then
    expect(sentCount).toBe(1);
    expect(publisher.published.map(({ data }) => data.userId)).toEqual(["u2"]);
  });

  it.each([
    { noticedOn: "2026-10-04", sentCount: 0 },
    { noticedOn: "2026-10-03", sentCount: 1 },
  ])(
    "저녁에 [$noticedOn]에 안내받은 사람에게 11월 2일 아침에는 [$sentCount]건을 보낸다",
    async ({ noticedOn, sentCount }) => {
      // Given
      history.copySent({
        userId: "u1",
        type: "WEATHER_EVENING",
        copyKey: "weatherFallback.EVENING.default",
        notificationDate: Temporal.PlainDate.from(noticedOn),
      });

      // When
      const result = await useCase.execute({
        users: [unlocatedUser("u1")],
        type: "WEATHER_MORNING",
        today: TODAY,
      });

      // Then
      expect(result).toBe(sentCount);
    },
  );

  it("뜸해진 사람에게는 안내하지 않는다", async () => {
    // When
    const sentCount = await useCase.execute({
      users: [unlocatedUser("u1", { lastActiveAt: "2026-10-29T03:00:00Z" })],
      type: "WEATHER_MORNING",
      today: TODAY,
    });

    // Then
    expect(sentCount).toBe(0);
    expect(publisher.batchOptions).toEqual([]);
  });

  it("모두 이미 받았으면 발행을 부르지 않는다", async () => {
    // Given
    history.notified("WEATHER_EVENING", ["u1"], TODAY);

    // When
    const sentCount = await useCase.execute({
      users: [unlocatedUser("u1")],
      type: "WEATHER_EVENING",
      today: TODAY,
    });

    // Then
    expect(sentCount).toBe(0);
    expect(publisher.batchOptions).toEqual([]);
  });
});
