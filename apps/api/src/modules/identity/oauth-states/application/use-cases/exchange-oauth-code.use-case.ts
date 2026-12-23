import type { ApplicationException } from "#api/shared/application/application.exception";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";

import type { RequestDevice } from "../../../shared/domain/request-metadata.constants.js";
import type { NotifyOAuthSignupUseCase } from "../../../users/application/use-cases/notify-oauth-signup.use-case.js";
import { invalidCredentials } from "../../../users/application/users.errors.js";
import { OAuthStateLogEvent } from "../oauth-states.log-events.js";
import type { OAuthStateRepositoryPort } from "../ports/oauth-state.repository.port.js";
import type { OAuthExchangeReadModel } from "../read-models/oauth-exchange.read-model.js";

export interface ExchangeOAuthCodeCommand {
  readonly code: string;
  readonly codeVerifier?: string;
  readonly device?: RequestDevice;
}

interface ExchangeOAuthCodeDependencies {
  readonly oauthStateRepository: Pick<OAuthStateRepositoryPort, "findByExchangeCode" | "save">;
  readonly oauthSignupNotifier: Pick<NotifyOAuthSignupUseCase, "execute">;
  readonly clock: ClockPort;
  readonly logger: ApplicationLoggerPort;
}

export class ExchangeOAuthCodeUseCase {
  readonly #dependencies: ExchangeOAuthCodeDependencies;

  constructor(dependencies: ExchangeOAuthCodeDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: ExchangeOAuthCodeCommand): Promise<OAuthExchangeReadModel> {
    const at = this.#dependencies.clock.now();
    const state = await this.#dependencies.oauthStateRepository.findByExchangeCode(input.code, at);
    const exchanged = state?.exchange({ codeVerifier: input.codeVerifier ?? null, now: at });
    if (state == null || exchanged?.kind !== "login") {
      throw this.#invalidCode();
    }
    const consumed = await this.#dependencies.oauthStateRepository.save(state);
    if (!consumed) {
      throw this.#invalidCode();
    }
    const { login } = exchanged;
    this.#dependencies.logger.debug({
      event: OAuthStateLogEvent.OAUTH_EXCHANGE_CONSUMED,
      userId: login.userId,
    });
    // 웹 콜백은 시스템 브라우저 요청이라 앱 버전·기기가 없다. 코드는 일회용이라 알림도 한 번만 나간다.
    if (login.isNewUser) {
      await this.#dependencies.oauthSignupNotifier.execute({
        userId: login.userId,
        provider: state.provider,
        device: input.device,
      });
    }
    return {
      accessToken: login.accessToken,
      refreshToken: login.refreshToken,
      userId: login.userId,
      userName: login.userName ?? undefined,
      profileImage: login.profileImage ?? undefined,
      accountRestored: login.accountRestored ?? undefined,
      isNewUser: login.isNewUser,
    };
  }

  #invalidCode(): ApplicationException {
    this.#dependencies.logger.warn({
      event: OAuthStateLogEvent.OAUTH_EXCHANGE_REJECTED,
      mode: "login",
    });
    return invalidCredentials();
  }
}
