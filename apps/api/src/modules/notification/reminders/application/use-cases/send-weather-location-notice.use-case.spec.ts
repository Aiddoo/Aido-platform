import { RecordingNotificationPublisher } from "#test/doubles/notification/recording-notification-publisher";
import { StubNotificationHistoryReader } from "#test/doubles/notification/stub-notification-history.reader";

import { SendWeatherLocationNoticeUseCase } from "./send-weather-location-notice.use-case.js";

const TODAY = Temporal.PlainDate.from("2026-11-02");

describe("SendWeatherLocationNoticeUseCase — 날씨 위치 설정 안내", () => {
  let publisher: RecordingNotificationPublisher;
  let history: StubNotificationHistoryReader;
  let useCase: SendWeatherLocationNoticeUseCase;

  beforeEach(() => {
    publisher = new RecordingNotificationPublisher();
    history = new StubNotificationHistoryReader();
    useCase = new SendWeatherLocationNoticeUseCase({
      notificationPublisher: publisher.batch,
      notificationHistoryReader: history,
    });
  });

  it.each([
    { type: "WEATHER_MORNING", templateKey: "weather.morning.fallback" },
    { type: "WEATHER_EVENING", templateKey: "weather.evening.fallback" },
  ] as const)("$type은 $templateKey 문구로 안내한다", async ({ type, templateKey }) => {
    // Given
    const users = [{ id: "u1", preference: { locale: "ko" } }];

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
      users: [
        { id: "u1", preference: null },
        { id: "u2", preference: null },
      ],
      type: "WEATHER_MORNING",
      today: TODAY,
    });

    // Then
    expect(sentCount).toBe(1);
    expect(publisher.published.map(({ data }) => data.userId)).toEqual(["u2"]);
  });

  it("모두 이미 받았으면 발행을 부르지 않는다", async () => {
    // Given
    history.notified("WEATHER_EVENING", ["u1"], TODAY);

    // When
    const sentCount = await useCase.execute({
      users: [{ id: "u1", preference: null }],
      type: "WEATHER_EVENING",
      today: TODAY,
    });

    // Then
    expect(sentCount).toBe(0);
    expect(publisher.batchOptions).toEqual([]);
  });
});
