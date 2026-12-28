import type { RecipientPage } from "#api/shared/application/recipient-page";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { ReminderTime } from "../../domain/local-clock.domain-service.js";
import type { LastUseRange } from "../../domain/recipient-activity.domain-service.js";
import type {
  WeatherFallbackUserReadModel,
  WeatherReminderUserReadModel,
} from "../read-models/scheduler.read-model.js";

export interface WeatherReminderParams {
  /** 이 분에 현지 날짜·시·분이 같은 시간대들 */
  readonly timezones: readonly string[];
  /** 이 분에 울릴 날씨 알림 시:분들(reminderTimesDueAt) */
  readonly times: readonly ReminderTime[];
  /** 마지막 활동(앱을 연 적이 없으면 가입)이 이 범위인 사람만 읽는다 */
  readonly lastUse: LastUseRange;
  /** 리마인더 시간을 바꾼 직후 그 사용자만 볼 때 */
  readonly userId?: UserId;
}

export abstract class WeatherReminderReaderPort {
  abstract listWeatherMorningUsersWithLocation(
    params: WeatherReminderParams,
    page: RecipientPage,
  ): Promise<WeatherReminderUserReadModel[]>;
  abstract listWeatherMorningFallbackUsers(
    params: WeatherReminderParams,
    page: RecipientPage,
  ): Promise<WeatherFallbackUserReadModel[]>;
  abstract listWeatherEveningUsersWithLocation(
    params: WeatherReminderParams,
    page: RecipientPage,
  ): Promise<WeatherReminderUserReadModel[]>;
  abstract listWeatherEveningFallbackUsers(
    params: WeatherReminderParams,
    page: RecipientPage,
  ): Promise<WeatherFallbackUserReadModel[]>;
}
