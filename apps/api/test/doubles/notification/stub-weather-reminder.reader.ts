import type { RecipientPage } from "#api/modules/notification/reminders/application/ports/recipient-page.port";
import {
  type WeatherReminderParams,
  WeatherReminderReaderPort,
} from "#api/modules/notification/reminders/application/ports/weather-reminder.reader.port";
import type {
  WeatherFallbackUserReadModel,
  WeatherReminderUserReadModel,
} from "#api/modules/notification/reminders/application/read-models/scheduler.read-model";
import { recipientPageOf } from "#test/doubles/notification/recipient-page-of";

// 아침·저녁 날씨 알림 수신자를 고정해 돌려주고 조회 조건을 기록한다
export class StubWeatherReminderReader extends WeatherReminderReaderPort {
  readonly userParams: WeatherReminderParams[] = [];
  usersWithLocation: WeatherReminderUserReadModel[] = [];
  fallbackUsers: WeatherFallbackUserReadModel[] = [];

  async listWeatherMorningUsersWithLocation(
    params: WeatherReminderParams,
    page: RecipientPage,
  ): Promise<WeatherReminderUserReadModel[]> {
    this.userParams.push(params);
    return recipientPageOf(this.usersWithLocation, page, ({ id }) => id);
  }

  async listWeatherMorningFallbackUsers(
    _params: WeatherReminderParams,
    page: RecipientPage,
  ): Promise<WeatherFallbackUserReadModel[]> {
    return recipientPageOf(this.fallbackUsers, page, ({ id }) => id);
  }

  async listWeatherEveningUsersWithLocation(
    params: WeatherReminderParams,
    page: RecipientPage,
  ): Promise<WeatherReminderUserReadModel[]> {
    this.userParams.push(params);
    return recipientPageOf(this.usersWithLocation, page, ({ id }) => id);
  }

  async listWeatherEveningFallbackUsers(
    _params: WeatherReminderParams,
    page: RecipientPage,
  ): Promise<WeatherFallbackUserReadModel[]> {
    return recipientPageOf(this.fallbackUsers, page, ({ id }) => id);
  }
}
