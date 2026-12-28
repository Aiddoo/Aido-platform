import { Inject, Injectable } from "@nestjs/common";

import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import {
  type FindMarketingReconfirmTargetsParams,
  type MarketingReconfirmTarget,
  UserConsentRepositoryPort,
} from "../../application/ports/user-consent.repository.port.js";
import { UserPreferenceRepositoryPort } from "../../application/ports/user-preference.repository.port.js";
import type {
  TodoToggle,
  UserNotificationSettingsAccessPort,
  UserSettingsProvisionerPort,
  UserStreakAccessPort,
  UserTimezoneReaderPort,
} from "../../application/ports/user-settings-access.port.js";
import { OnTodoToggledUseCase } from "../../application/use-cases/on-todo-toggled.use-case.js";
import { SeedUserSettingsUseCase } from "../../application/use-cases/seed-user-settings.use-case.js";
import { UpdateMarketingPushConsentUseCase } from "../../application/use-cases/update-marketing-push-consent.use-case.js";
import { UpsertPushLocaleUseCase } from "../../application/use-cases/upsert-push-locale.use-case.js";
import { UpsertPushTimezoneUseCase } from "../../application/use-cases/upsert-push-timezone.use-case.js";
import type { ConsentAgreement } from "../../domain/user-consent.entity.js";

type PreferenceQueries = Pick<
  UserPreferenceRepositoryPort,
  "findReadModelByUserId" | "listReadModelsByUserIds"
>;
type ConsentOperations = Pick<
  UserConsentRepositoryPort,
  "findByUserId" | "listByUserIds" | "listMarketingReconfirmTargets" | "claimMarketingReconfirm"
>;

@Injectable()
export class UserSettingsAccessAdapter
  implements
    UserSettingsProvisionerPort,
    UserStreakAccessPort,
    UserNotificationSettingsAccessPort,
    UserTimezoneReaderPort
{
  readonly #seedUserSettingsUseCase: SeedUserSettingsUseCase;
  readonly #onTodoToggledUseCase: OnTodoToggledUseCase;
  readonly #upsertPushTimezoneUseCase: UpsertPushTimezoneUseCase;
  readonly #upsertPushLocaleUseCase: UpsertPushLocaleUseCase;
  readonly #updateMarketingPushConsentUseCase: UpdateMarketingPushConsentUseCase;
  readonly #preferenceRepository: PreferenceQueries;
  readonly #consentRepository: ConsentOperations;

  constructor(
    seedUserSettingsUseCase: SeedUserSettingsUseCase,
    onTodoToggledUseCase: OnTodoToggledUseCase,
    upsertPushTimezoneUseCase: UpsertPushTimezoneUseCase,
    upsertPushLocaleUseCase: UpsertPushLocaleUseCase,
    updateMarketingPushConsentUseCase: UpdateMarketingPushConsentUseCase,
    @Inject(UserPreferenceRepositoryPort) preferenceRepository: PreferenceQueries,
    @Inject(UserConsentRepositoryPort) consentRepository: ConsentOperations,
  ) {
    this.#seedUserSettingsUseCase = seedUserSettingsUseCase;
    this.#onTodoToggledUseCase = onTodoToggledUseCase;
    this.#upsertPushTimezoneUseCase = upsertPushTimezoneUseCase;
    this.#upsertPushLocaleUseCase = upsertPushLocaleUseCase;
    this.#updateMarketingPushConsentUseCase = updateMarketingPushConsentUseCase;
    this.#preferenceRepository = preferenceRepository;
    this.#consentRepository = consentRepository;
  }

  seedDefaults(userId: UserId, consent: ConsentAgreement): Promise<void> {
    return this.#seedUserSettingsUseCase.execute({ userId: userId.value, consent });
  }

  recordTodoToggle(toggle: TodoToggle): Promise<void> {
    return this.#onTodoToggledUseCase.execute({
      userId: toggle.userId.value,
      completed: toggle.completed,
      timezone: toggle.timezone,
      todayStats: toggle.todayStats ?? undefined,
    });
  }

  findPreferenceReadModel(userId: UserId) {
    return this.#preferenceRepository.findReadModelByUserId(userId);
  }

  async findStoredTimezone(userId: UserId): Promise<string | null> {
    const record = await this.#preferenceRepository.findReadModelByUserId(userId);
    return record?.timezone ?? null;
  }

  listPreferenceReadModelsByUserIds(userIds: readonly UserId[]) {
    return this.#preferenceRepository.listReadModelsByUserIds(userIds);
  }

  findConsentReadModel(userId: UserId) {
    return this.#consentRepository.findByUserId(userId);
  }

  listConsentReadModelsByUserIds(userIds: readonly UserId[]) {
    return this.#consentRepository.listByUserIds(userIds);
  }

  upsertPushTimezone(userId: UserId, timezone: string): Promise<void> {
    return this.#upsertPushTimezoneUseCase.execute({ userId: userId.value, timezone });
  }

  upsertPushLocale(userId: UserId, locale: string): Promise<void> {
    return this.#upsertPushLocaleUseCase.execute({ userId: userId.value, locale });
  }

  async updateMarketingPushConsent(userId: UserId, agreed: boolean): Promise<void> {
    await this.#updateMarketingPushConsentUseCase.execute({ userId: userId.value, agreed });
  }

  listMarketingReconfirmTargets(
    params: FindMarketingReconfirmTargetsParams,
  ): Promise<MarketingReconfirmTarget[]> {
    return this.#consentRepository.listMarketingReconfirmTargets(params);
  }

  claimMarketingReconfirm(
    userIds: readonly UserId[],
    params: { readonly cutoff: Temporal.Instant; readonly at: Temporal.Instant },
  ): Promise<MarketingReconfirmTarget[]> {
    return this.#consentRepository.claimMarketingReconfirm(userIds, params);
  }
}
