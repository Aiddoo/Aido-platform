import type { AiDataSharingConsentVersion } from "@aido/api/vocabulary";

import type { AiDataSharingConsentReaderPort } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { canShareWithAi } from "../../../shared/domain/ai-data-sharing-consent.domain-service.js";
import { aiDataSharingConsentRequired } from "../ai-generations.errors.js";

interface RequireRequestAiConsentDependencies {
  readonly consentReader: Pick<AiDataSharingConsentReaderPort, "getAiDataSharingConsent">;
  readonly clock: ClockPort;
}

export class RequireRequestAiConsentUseCase {
  readonly #dependencies: RequireRequestAiConsentDependencies;

  constructor(dependencies: RequireRequestAiConsentDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(
    userId: UserId,
    appVersion: string | null | undefined,
  ): Promise<AiDataSharingConsentVersion | null> {
    const { consentReader, clock } = this.#dependencies;
    // 가드 통과 뒤에도 철회할 수 있어 생성 직전에 동의를 다시 읽는다.
    const consent = await consentReader.getAiDataSharingConsent(userId);
    if (!canShareWithAi({ consent, appVersion, now: clock.now() })) {
      throw aiDataSharingConsentRequired(consent.status().decision);
    }
    return consent.status().agreedVersion;
  }
}
