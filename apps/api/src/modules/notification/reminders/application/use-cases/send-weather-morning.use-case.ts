import { USER_PREFERENCE_DEFAULTS } from "@aido/api/vocabulary";
import { groupBy } from "es-toolkit";
import { match } from "ts-pattern";

import {
  decideMorningWeatherBriefing,
  type MorningWeatherBriefing,
} from "#api/modules/weather/weather-reports/weather-weather-reports.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { readRecipientPages, sendRecipientPages } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { instantFromDate } from "#api/shared/domain/time/instant";
import {
  resolveDateBoundaryTimezone,
  resolveDeliveryTimezone,
} from "#api/shared/domain/time/timezone-name";

import type { PublishNotificationBatchUseCase } from "../../../notifications/application/use-cases/publish-notification-batch.use-case.js";
import type { NotificationHistoryReaderPort } from "../../../notifications/notification-notifications.public.js";
import type {
  LocalizedVariantInput,
  NotificationMessage,
} from "../../../shared/application/messages/notification-copy-catalog.messages.js";
import { formatWeatherNotificationTime } from "../../../shared/application/messages/notification-copy-format.messages.js";
import {
  createWeatherMorningNotificationMessage,
  createWeatherRescheduleAction,
} from "../../../shared/application/messages/weather-notification.messages.js";
import type { NotificationAction } from "../../../shared/domain/notification-draft.constants.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import type { ReminderWeatherReportReaderPort } from "../ports/reminder-weather-report.reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { WeatherBriefingTodoReaderPort } from "../ports/weather-briefing-todo.reader.port.js";
import type { WeatherReminderReaderPort } from "../ports/weather-reminder.reader.port.js";
import type {
  WeatherReminderTodoReadModel,
  WeatherReminderUserReadModel,
} from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";
import {
  buildWeatherNotification,
  type LocatedWeatherReminderUser,
  weatherRecipientLocale,
  weatherReminderParamsOf,
  weatherVariantContext,
  weatherRecipientsOf,
} from "../weather-reminder-delivery.mapper.js";
import type { SendWeatherLocationNoticeUseCase } from "./send-weather-location-notice.use-case.js";

const NOTIFICATION_TYPE = "WEATHER_MORNING";

interface WeatherMorningStrategyDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly reader: Pick<
    WeatherReminderReaderPort,
    "listWeatherMorningFallbackUsers" | "listWeatherMorningUsersWithLocation"
  >;
  readonly todoReader: Pick<WeatherBriefingTodoReaderPort, "listTodayTodos">;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
  readonly locationNotice: Pick<SendWeatherLocationNoticeUseCase, "execute">;
  readonly weatherReportReader: Pick<ReminderWeatherReportReaderPort, "readReports">;
  readonly clock: Pick<ClockPort, "now">;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

/**
 * 아침 날씨 알림. 앱 화면과 같은 v2 리포트(칸 캐시 공유)와 오늘 할 일로 아이두 브리핑과 같은 내용을 보낸다.
 * 리포트는 알림 대상(설정 시각·위치 있음·오늘 미발송)만 조회하므로 대상이 아닌 사용자로 공급자를 부르지 않는다.
 */
export class SendWeatherMorningUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: WeatherMorningStrategyDependencies;

  constructor(dependencies: WeatherMorningStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(timezoneContext: TimezoneContext): Promise<{ sent: number }> {
    // 가을 DST로 두 번째 오는 시각처럼 울릴 시각이 없는 분은 조회하지 않는다
    if (timezoneContext.reminderTimes.length === 0) {
      return { sent: 0 };
    }
    const { timezones, localHour, localMinute, today } = timezoneContext;

    // 1단계: 위치 있는 유저 → 날씨 알림 (예보를 받지 못하면 보내지 않는다)
    const weather = await this.#sendWeatherNotifications(timezoneContext, today);

    const fallbackSent = await this.#sendFallbackNotifications(timezoneContext, today);

    const total = weather.sent + fallbackSent;
    // 공급자 장애로 한 건도 못 보낸 날도 몇 명이 못 받았는지 남긴다
    if (total > 0 || weather.unavailable > 0) {
      this.#dependencies.logger.log({
        event: ReminderLogEvent.WEATHER_MORNING_SENT,
        timezones,
        localHour,
        localMinute,
        weatherCount: weather.sent,
        unavailableCount: weather.unavailable,
        fallbackCount: fallbackSent,
      });
    }
    return { sent: total };
  }

  async #sendWeatherNotifications(
    timezoneContext: TimezoneContext,
    today: Temporal.PlainDate,
  ): Promise<{ sent: number; unavailable: number }> {
    const params = weatherReminderParamsOf(timezoneContext, "located");
    if (params == null) {
      return { sent: 0, unavailable: 0 };
    }
    let sent = 0;
    let unavailable = 0;
    for await (const users of readRecipientPages(
      (page) => this.#dependencies.reader.listWeatherMorningUsersWithLocation(params, page),
      ({ id }) => id,
    )) {
      const result = await this.#sendWeatherPage(users, today);
      sent += result.sent;
      unavailable += result.unavailable;
    }
    return { sent, unavailable };
  }

  async #sendWeatherPage(
    users: readonly WeatherReminderUserReadModel[],
    today: Temporal.PlainDate,
  ): Promise<{ sent: number; unavailable: number }> {
    const targets = await this.#findTargets(users, today);
    if (targets.length === 0) {
      return { sent: 0, unavailable: 0 };
    }

    const now = this.#dependencies.clock.now();
    const [todos, reports] = await Promise.all([
      this.#listTodayTodos(targets, now),
      this.#dependencies.weatherReportReader.readReports(
        targets.map((user) => ({
          key: user.id,
          latitude: user.location.latitude,
          longitude: user.location.longitude,
          language: weatherRecipientLocale(user),
        })),
        now,
      ),
    ]);
    const todosByUser = groupBy(todos, (todo) => todo.userId);

    const notifications = targets.flatMap((user) => {
      const locale = weatherRecipientLocale(user);
      const variantContext = weatherVariantContext(NOTIFICATION_TYPE, user.id, today);
      const located = reports.get(user.id);
      const deliveryTimezone = resolveDeliveryTimezone(user.timezone);
      const briefing =
        located == null
          ? null
          : decideMorningWeatherBriefing(
              located.report,
              (todosByUser[user.id] ?? []).map((todo) => ({
                id: todo.id,
                title: todo.title,
                scheduledAt: instantFromDate(todo.scheduledTime),
              })),
              { now, timezone: deliveryTimezone, locationTimezone: located.timezone },
            );
      // 틀린 날씨나 빈 안내를 보내느니 하루 쉰다
      if (briefing == null) {
        return [];
      }
      return [
        buildWeatherNotification({
          userId: user.id,
          type: NOTIFICATION_TYPE,
          message: briefingMessageOf(user, briefing, {
            translator: this.#dependencies.translator,
            locale,
            variantContext,
          }),
          action: rescheduleActionOf(briefing),
          today,
        }),
      ];
    });

    if (notifications.length > 0) {
      await this.#dependencies.notificationPublisher.execute(notifications);
    }
    return { sent: notifications.length, unavailable: targets.length - notifications.length };
  }

  // 위치가 있고 오늘 같은 알림을 받지 않은 사용자
  async #findTargets(
    users: readonly WeatherReminderUserReadModel[],
    today: Temporal.PlainDate,
  ): Promise<LocatedWeatherReminderUser[]> {
    const locatedUsers = weatherRecipientsOf(users, today);
    if (locatedUsers.length === 0) {
      return [];
    }
    const alreadyNotified =
      await this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: locatedUsers.map(({ id }) => UserId.reconstitute(id)),
        type: NOTIFICATION_TYPE,
        notificationDate: today,
      });
    return locatedUsers.filter(({ id }) => !alreadyNotified.has(id));
  }

  // 오늘·다음 자정은 시간대마다 정한다. 지금 현지 시각이 같아도 자정 전 서머타임 전환은 다를 수 있다
  // 오늘은 이 알림을 울린 발송 시간대의 날짜이고, 할 일 벽시계는 저장된 시간대 그대로 읽는다(저장된 UTC는 진짜 UTC)
  async #listTodayTodos(
    targets: readonly WeatherReminderUserReadModel[],
    now: Temporal.Instant,
  ): Promise<WeatherReminderTodoReadModel[]> {
    const targetsByTimezone = groupBy(targets, (user) => user.timezone);
    const todosByTimezone = await Promise.all(
      Object.entries(targetsByTimezone).map(([storedTimezone, users]) => {
        const deliveryTimezone = resolveDeliveryTimezone(storedTimezone);
        const date = now.toZonedDateTimeISO(deliveryTimezone).toPlainDate();
        return this.#dependencies.todoReader.listTodayTodos({
          userIds: users.map((user) => UserId.reconstitute(user.id)),
          date,
          timezone: resolveDateBoundaryTimezone(storedTimezone),
          from: now,
          until: date.add({ days: 1 }).toZonedDateTime(deliveryTimezone).toInstant(),
        });
      }),
    );
    return todosByTimezone.flat();
  }

  async #sendFallbackNotifications(
    timezoneContext: TimezoneContext,
    today: Temporal.PlainDate,
  ): Promise<number> {
    const params = weatherReminderParamsOf(timezoneContext, "unlocated");
    if (params == null) {
      return 0;
    }
    return sendRecipientPages(
      readRecipientPages(
        (page) => this.#dependencies.reader.listWeatherMorningFallbackUsers(params, page),
        ({ id }) => id,
      ),
      (users) =>
        this.#dependencies.locationNotice.execute({ users, type: NOTIFICATION_TYPE, today }),
    );
  }
}

/** 비·뇌우·더위와 겹친 할 일은 앱의 옮기기 화면으로 보낸다. 눈은 앱처럼 옮기기 대신 일찍 나가기를 권한다 */
function rescheduleActionOf(briefing: MorningWeatherBriefing): NotificationAction | null {
  if (briefing.kind === "todoHot") {
    return createWeatherRescheduleAction(briefing.todoIds, "heat");
  }
  if (briefing.kind === "todoWet" && briefing.hazard !== "snow") {
    return createWeatherRescheduleAction(briefing.todoIds, "rain");
  }
  return null;
}

/** 사용자의 시각 표기와 문구 시각의 시간대로 아침 브리핑 문구를 만든다 */
function briefingMessageOf(
  user: WeatherReminderUserReadModel,
  briefing: MorningWeatherBriefing,
  rendering: Required<LocalizedVariantInput>,
): NotificationMessage {
  const timeFormat = user.preference?.timeFormat ?? USER_PREFERENCE_DEFAULTS.TIME_FORMAT;
  const timezone = displayTimezoneOf(briefing, {
    wallClockTimezone: resolveDateBoundaryTimezone(user.timezone),
    deliveryTimezone: resolveDeliveryTimezone(user.timezone),
  });
  return createWeatherMorningNotificationMessage({
    briefing,
    ...rendering,
    timezone,
    timeFormat,
    formatTime: (instant) =>
      formatWeatherNotificationTime(instant, { locale: rendering.locale, timezone, timeFormat }),
  });
}

/**
 * 문구 시각을 읽을 시간대. 할 일 시각은 그 벽시계를 만든 저장 시간대로 읽어야 고른 시각 그대로 보이고,
 * 예보 시각은 알림을 보낸 발송 시간대로 읽어야 오늘·내일 판정과 같은 시계다.
 */
function displayTimezoneOf(
  briefing: MorningWeatherBriefing,
  timezones: { readonly wallClockTimezone: string; readonly deliveryTimezone: string },
): string {
  return match(briefing)
    .with({ kind: "todoWet" }, { kind: "todoHot" }, () => timezones.wallClockTimezone)
    .with({ kind: "wetLater" }, { kind: "summary" }, () => timezones.deliveryTimezone)
    .exhaustive();
}
