import type { SupportedLocale } from "@aido/api/vocabulary";

import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { UserLocalePreferenceReadModel } from "../read-models/user-locale-preference.read-model.js";

export interface RequestedLocale {
  readonly timezone: string | undefined;
  readonly requestedLocale: SupportedLocale | null;
}

// 요청에서 생략한 시간대와 언어만 저장된 사용자 설정으로 채운다.
export abstract class RequestLocaleResolverPort {
  abstract execute(
    userId: UserId,
    requested: RequestedLocale,
  ): Promise<UserLocalePreferenceReadModel>;
}
