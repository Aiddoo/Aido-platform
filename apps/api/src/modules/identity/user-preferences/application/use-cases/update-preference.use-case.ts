import { pick } from "es-toolkit";

import { premiumFeatureDenied } from "#api/modules/access/feature-grants/access-feature-grants.public";
import type { EntitlementReaderPort } from "#api/modules/access/feature-grants/access-feature-grants.public";
import type { ReminderTimezoneCachePort } from "#api/modules/notification/reminders/notification-reminders-queries.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  isUtcOffsetTimezone,
  parseDeviceReportedTimezone,
  parseTimezoneName,
} from "#api/shared/domain/time/timezone-name";

import { ReminderTime } from "../../domain/reminder-time.vo.js";
import type { ReminderScheduleEnqueuerPort } from "../ports/reminder-schedule-enqueuer.port.js";
import type { TodoTimezoneRebaseEnqueuerPort } from "../ports/todo-timezone-rebase-enqueuer.port.js";
import type { UserPreferenceRepositoryPort } from "../ports/user-preference.repository.port.js";
import type { UserSettingsCachePort } from "../ports/user-settings-cache.port.js";
import {
  APP_PREFERENCE_FIELDS,
  REMINDER_TIME_FIELDS,
  toUpdatedPreferenceReadModel,
  type PreferenceReadModel,
} from "../read-models/preference.read-model.js";
import { invalidTimezone } from "../user-preferences.errors.js";
import { UserPreferenceLockKeys } from "../user-preferences.lock-keys.js";
import { UserPreferenceLogEvent } from "../user-preferences.log-events.js";

export type UpdatePreferenceCommand = Readonly<Partial<PreferenceReadModel>> & {
  readonly userId: string;
};

interface UpdatePreferenceDependencies {
  readonly preferenceRepository: Pick<UserPreferenceRepositoryPort, "getByUserId" | "save">;
  readonly mutationLock: Pick<MutationLockPort, "acquire">;
  readonly entitlement: Pick<EntitlementReaderPort, "canInTransaction">;
  readonly cache: Pick<UserSettingsCachePort, "invalidateUserPreference">;
  readonly reminderTimezoneCache: ReminderTimezoneCachePort;
  readonly reminderEnqueuer: Pick<ReminderScheduleEnqueuerPort, "enqueueReminderHourChanged">;
  readonly todoTimezoneRebase: TodoTimezoneRebaseEnqueuerPort;
  readonly unitOfWork: UnitOfWorkPort;
  readonly clock: ClockPort;
  readonly logger: ApplicationLoggerPort;
}

/**
 * 설정 변경 body의 시간대. 모르는 이름은 거절하고, 옛 서버가 받던 고정 오프셋과 UTC와 같은 이름(기기 보고 규칙)은
 * 출시 계약을 좁히지 않도록 4xx 없이 저장하지 않는다.
 */
function requestedTimezoneOf(raw: string | undefined): string | undefined {
  if (raw == null) {
    return undefined;
  }
  if (parseTimezoneName(raw) == null && !isUtcOffsetTimezone(raw)) {
    throw invalidTimezone();
  }
  return parseDeviceReportedTimezone(raw) ?? undefined;
}

export class UpdatePreferenceUseCase {
  readonly #dependencies: UpdatePreferenceDependencies;

  constructor(dependencies: UpdatePreferenceDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: UpdatePreferenceCommand): Promise<PreferenceReadModel> {
    const userId = UserId.reconstitute(input.userId);
    const requiresReminderAccess = REMINDER_TIME_FIELDS.some((field) => input[field] != null);
    const {
      preferenceRepository,
      todoTimezoneRebase,
      clock,
      entitlement,
      unitOfWork,
      mutationLock,
    } = this.#dependencies;
    const { updated, previous, changed, created } = await unitOfWork.run(async () => {
      await mutationLock.acquire([UserPreferenceLockKeys.preference(userId)]);
      if (
        requiresReminderAccess &&
        !(await entitlement.canInTransaction(userId, "CUSTOM_REMINDER_TIME"))
      ) {
        throw premiumFeatureDenied("CUSTOM_REMINDER_TIME");
      }
      ReminderTime.create(input);
      const timezone = requestedTimezoneOf(input.timezone);
      const preference = await preferenceRepository.getByUserId(userId);
      const created = preference.toPrimitives().settings == null;
      const previous = preference.settings;
      const changed = preference.changeSettings({
        ...pick(input, APP_PREFERENCE_FIELDS),
        timezone,
      });
      if (!changed) {
        return { previous, updated: previous, changed, created };
      }
      await preferenceRepository.save(preference);
      if (preference.settings.timezone !== previous.timezone) {
        await todoTimezoneRebase.enqueueRebase(userId, clock.now());
      }
      return { previous, updated: preference.settings, changed, created };
    });
    if (!changed) {
      return toUpdatedPreferenceReadModel(updated);
    }
    await this.#dependencies.cache.invalidateUserPreference(userId);
    if (
      created ||
      updated.timezone !== previous.timezone ||
      updated.pushEnabled !== previous.pushEnabled
    ) {
      await this.#dependencies.reminderTimezoneCache.invalidateActiveTimezones();
    }

    this.#dependencies.logger.log({
      event: UserPreferenceLogEvent.UPDATED,
      userId: input.userId,
      pushEnabled: updated.pushEnabled,
      nightPushEnabled: updated.nightPushEnabled,
      timezone: updated.timezone,
    });

    // 변경한 시각의 cron이 이미 지난 경우에도 리마인더를 즉시 반영한다.
    if (REMINDER_TIME_FIELDS.some((field) => updated[field] !== previous[field])) {
      this.#dependencies.reminderEnqueuer.enqueueReminderHourChanged({
        userId,
        timezone: updated.timezone,
        morningReminderHour: input.morningReminderHour,
        morningReminderMinute: input.morningReminderMinute,
        eveningReminderHour: input.eveningReminderHour,
        eveningReminderMinute: input.eveningReminderMinute,
      });
    }

    return toUpdatedPreferenceReadModel(updated);
  }
}
