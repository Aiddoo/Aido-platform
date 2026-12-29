import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PublishNotificationBatchUseCase } from "../../../notifications/application/use-cases/publish-notification-batch.use-case.js";
import type { NotificationHistoryReaderPort } from "../../../notifications/notification-notifications.public.js";
import { WEATHER_FALLBACK_COPY } from "../../../shared/application/messages/notification-copy-templates.messages.js";
import {
  createWeatherEveningFallbackNotificationMessage,
  createWeatherMorningFallbackNotificationMessage,
} from "../../../shared/application/messages/weather-notification.messages.js";
import { WEATHER_LOCATION_NOTICE_INTERVAL_DAYS } from "../../domain/recipient-activity.constants.js";
import { recipientActivityStatusOf } from "../../domain/recipient-activity.domain-service.js";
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
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds" | "listUserIdsNotifiedWithCopy"
  >;
}

// 날씨 문구와 섞이지 않게 템플릿 키 뒤의 점까지 맞춘다
const LOCATION_NOTICE_COPY_KEY_PREFIXES = Object.values(WEATHER_FALLBACK_COPY).map(
  ({ key }) => `${key}.`,
);

/** 위치가 없어 날씨를 알려 줄 수 없는, 처음이거나 쓰는 중인 사용자에게 위치 설정을 안내한다. 보낸 수를 돌려준다 */
export class SendWeatherLocationNoticeUseCase {
  readonly #dependencies: SendWeatherLocationNoticeDependencies;

  constructor(dependencies: SendWeatherLocationNoticeDependencies) {
    this.#dependencies = dependencies;
  }

  async execute({ users, type, today }: SendWeatherLocationNoticeCommand): Promise<number> {
    const usingUsers = users.filter((user) => {
      const { state } = recipientActivityStatusOf(user, today);
      return state === "new" || state === "active";
    });
    if (usingUsers.length === 0) {
      return 0;
    }

    const userIds = usingUsers.map(({ id }) => UserId.reconstitute(id));
    const { notificationHistoryReader } = this.#dependencies;
    const [alreadyNotified, recentlyGuided] = await Promise.all([
      notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds,
        type,
        notificationDate: today,
      }),
      // 아침·저녁을 합쳐 센다
      notificationHistoryReader.listUserIdsNotifiedWithCopy({
        userIds,
        types: ["WEATHER_MORNING", "WEATHER_EVENING"],
        copyKeyPrefixes: LOCATION_NOTICE_COPY_KEY_PREFIXES,
        since: today.subtract({ days: WEATHER_LOCATION_NOTICE_INTERVAL_DAYS - 1 }),
      }),
    ]);
    const targets = usingUsers.filter(
      ({ id }) => !alreadyNotified.has(id) && !recentlyGuided.has(id),
    );
    if (targets.length === 0) {
      return 0;
    }

    const notifications = targets.map((user) =>
      toLocationNotice(user, { type, today, translator: this.#dependencies.translator }),
    );
    await this.#dependencies.notificationPublisher.execute(notifications);
    return notifications.length;
  }
}

function toLocationNotice(
  user: WeatherFallbackUserReadModel,
  {
    type,
    today,
    translator,
  }: {
    readonly type: WeatherNotificationType;
    readonly today: Temporal.PlainDate;
    readonly translator: Pick<MessageTranslatorPort, "translate">;
  },
) {
  const createMessageByType = {
    WEATHER_MORNING: createWeatherMorningFallbackNotificationMessage,
    WEATHER_EVENING: createWeatherEveningFallbackNotificationMessage,
  };
  return buildWeatherNotification({
    userId: user.id,
    type,
    message: createMessageByType[type]({
      translator,
      locale: weatherRecipientLocale(user),
      variantContext: weatherVariantContext(type, user.id, today),
    }),
    action: null,
    today,
  });
}
