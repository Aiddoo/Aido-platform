import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  NotificationHistoryReaderPort,
  PublishNotificationBatchUseCase,
} from "../../../notifications/notification-notifications.public.js";
import {
  createWeatherEveningFallbackNotificationMessage,
  createWeatherMorningFallbackNotificationMessage,
} from "../../../shared/application/messages/weather-notification.messages.js";
import type { WeatherFallbackUserReadModel } from "../read-models/scheduler.read-model.js";
import {
  buildWeatherNotification,
  type WeatherNotificationType,
  weatherRecipientLocale,
  weatherVariantContext,
} from "../weather-reminder-delivery.mapper.js";

export interface SendWeatherLocationNoticeCommand {
  readonly users: readonly WeatherFallbackUserReadModel[];
  readonly type: WeatherNotificationType;
  readonly today: Temporal.PlainDate;
}

interface SendWeatherLocationNoticeDependencies {
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
}

/** 위치가 없어 날씨를 알려 줄 수 없는 사용자에게 위치 설정을 안내한다. 보낸 수를 돌려준다 */
export class SendWeatherLocationNoticeUseCase {
  readonly #dependencies: SendWeatherLocationNoticeDependencies;

  constructor(dependencies: SendWeatherLocationNoticeDependencies) {
    this.#dependencies = dependencies;
  }

  async execute({ users, type, today }: SendWeatherLocationNoticeCommand): Promise<number> {
    const alreadyNotified =
      await this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: users.map(({ id }) => UserId.reconstitute(id)),
        type,
        notificationDate: today,
      });
    const targets = users.filter(({ id }) => !alreadyNotified.has(id));
    if (targets.length === 0) {
      return 0;
    }

    const notifications = targets.map((user) => toLocationNotice(user, type, today));
    await this.#dependencies.notificationPublisher.execute(notifications);
    return notifications.length;
  }
}

function toLocationNotice(
  user: WeatherFallbackUserReadModel,
  type: WeatherNotificationType,
  today: Temporal.PlainDate,
) {
  const createMessageByType = {
    WEATHER_MORNING: createWeatherMorningFallbackNotificationMessage,
    WEATHER_EVENING: createWeatherEveningFallbackNotificationMessage,
  };
  return buildWeatherNotification({
    userId: user.id,
    type,
    message: createMessageByType[type]({
      locale: weatherRecipientLocale(user),
      variantContext: weatherVariantContext(type, user.id, today),
    }),
    action: null,
    today,
  });
}
