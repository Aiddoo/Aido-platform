import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  RequestedLocale,
  RequestLocaleResolverPort,
} from "../ports/request-locale-resolver.port.js";
import type { UserLocalePreferenceReaderPort } from "../ports/user-locale-preference.reader.port.js";
import type { UserLocalePreferenceReadModel } from "../read-models/user-locale-preference.read-model.js";

interface ResolveRequestLocaleDependencies {
  readonly localePreferenceReader: Pick<UserLocalePreferenceReaderPort, "read">;
}

/**
 * 헤더 값을 우선하고, 빠진 값만 저장된 사용자 설정으로 채운다.
 * 구 클라이언트가 X-Timezone을 빠뜨려도 KST 사용자의 "내일"이 UTC로 계산되지 않게 한다.
 */
export class ResolveRequestLocaleUseCase implements RequestLocaleResolverPort {
  readonly #dependencies: ResolveRequestLocaleDependencies;

  constructor(dependencies: ResolveRequestLocaleDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(
    userId: UserId,
    requested: RequestedLocale,
  ): Promise<UserLocalePreferenceReadModel> {
    const { timezone, requestedLocale } = requested;
    if (timezone != null && requestedLocale != null) {
      return { timezone, locale: requestedLocale };
    }
    const stored = await this.#dependencies.localePreferenceReader.read(userId);
    return { timezone: timezone ?? stored.timezone, locale: requestedLocale ?? stored.locale };
  }
}
