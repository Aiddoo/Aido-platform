import type { ApiError } from '@src/core/errors/api-error';
import { fail, ok, type Result } from '@src/core/errors/result';
import type { AppLogger } from '@src/core/ports/app-logger';
import type { AppleSignInResult, SocialAuthGateway } from '@src/core/ports/social-auth-gateway';
import type { TokenStore } from '@src/core/ports/token-store';
import type { SessionEpoch } from '@src/core/session/session-epoch';
import { BusinessError, getErrorMessage } from '@src/shared/errors';
import { match } from 'ts-pattern';

import type { AuthApi } from '../apis/auth.api';
import {
  type SessionDeviceType,
  toAppleLinkRequest,
  toAppleSignInRequest,
  toEmailLoginRequest,
} from '../apis/auth.mapper';
import { findOAuthCode } from '../apis/oauth.mapper';
import { AUTH_LOG_EVENT } from '../constants/auth-log-events';
import { type AuthTokens, AuthTokensPolicy } from '../domains/auth-tokens.model';
import { AUTH_ERROR_CODE } from '../domains/auth.error';
import {
  type OAuthProviderSlug,
  type OAuthStartMode,
  type OAuthStartProvider,
} from '../domains/oauth.model';
import type {
  DeleteAccountInput,
  ExchangeCodeInput,
  VerifyEmailInput,
} from '../schemas/auth-request.schema';

type SignInError = ApiError | BusinessError;
type AppleCredential = Extract<AppleSignInResult, { type: 'success' }>;

function cancelledLogin() {
  return fail(new BusinessError(AUTH_ERROR_CODE.LOGIN_CANCELLED));
}

interface SignInServicePorts {
  authApi: Pick<
    AuthApi,
    | 'login'
    | 'signInWithApple'
    | 'exchangeCode'
    | 'verifyEmail'
    | 'linkWithCode'
    | 'linkWithIdToken'
    | 'deleteAccount'
  >;
  sessionEpoch: Pick<SessionEpoch, 'current'>;
  tokenStore: Pick<TokenStore, 'save' | 'clear'>;
  socialAuth: Pick<SocialAuthGateway, 'openOAuthSession' | 'signInWithApple'>;
  /** 서버가 기기 종류별로 세션을 구분한다. 조립이 실행 플랫폼에서 정해 앱에는 WEB이 없다 */
  deviceType: Exclude<SessionDeviceType, 'WEB'>;
  logger: Pick<AppLogger, 'warn'>;
}

/** 소셜 인증 창과 이 기기의 토큰을 엮는다. 인증 상태 전환과 추적은 mutation이 한다 */
export class SignInService {
  #latestAttempt = 0;
  #committedEpoch: number | null = null;
  readonly #sessionEpoch: SignInServicePorts['sessionEpoch'];
  readonly #authApi: SignInServicePorts['authApi'];
  readonly #tokenStore: SignInServicePorts['tokenStore'];
  readonly #socialAuth: SignInServicePorts['socialAuth'];
  readonly #deviceType: SignInServicePorts['deviceType'];
  readonly #logger: SignInServicePorts['logger'];

  constructor({
    authApi,
    sessionEpoch,
    tokenStore,
    socialAuth,
    deviceType,
    logger,
  }: SignInServicePorts) {
    this.#authApi = authApi;
    this.#sessionEpoch = sessionEpoch;
    this.#tokenStore = tokenStore;
    this.#socialAuth = socialAuth;
    this.#deviceType = deviceType;
    this.#logger = logger;
  }

  emailLogin = (credentials: { email: string; password: string }) =>
    this.#signIn(() => this.#authApi.login(toEmailLoginRequest(credentials, this.#deviceType)));

  verifyEmail = (input: VerifyEmailInput) => this.#signIn(() => this.#authApi.verifyEmail(input));

  socialLogin = (provider: OAuthProviderSlug) =>
    this.#signIn(async (isCurrent) => {
      if (provider === 'apple') {
        const credential = await this.#signInWithApple();
        if (!credential.ok) {
          return credential;
        }
        if (!isCurrent()) {
          return cancelledLogin();
        }
        return this.#authApi.signInWithApple(
          toAppleSignInRequest(credential.value, this.#deviceType),
        );
      }

      const exchange = await this.#openOAuth(provider, 'login');
      if (!exchange.ok) {
        return exchange;
      }
      if (!isCurrent()) {
        return cancelledLogin();
      }
      return this.#authApi.exchangeCode(exchange.value);
    });

  /** 인증된 요청이라 토큰을 저장하지 않는다 */
  linkAccount = async (
    provider: OAuthProviderSlug,
  ): Promise<Result<{ message: string }, SignInError>> => {
    if (provider === 'apple') {
      const credential = await this.#signInWithApple();
      if (!credential.ok) {
        return credential;
      }
      return this.#authApi.linkWithIdToken(toAppleLinkRequest(credential.value));
    }

    const exchange = await this.#openOAuth(provider, 'link');
    if (!exchange.ok) {
      return exchange;
    }
    return this.#authApi.linkWithCode(exchange.value);
  };

  /** 세션 만료(`SessionManager.end`)와 로그아웃 말고 토큰을 지우는 유일한 경로다 */
  deleteAccount = async (input: DeleteAccountInput) => {
    const result = await this.#authApi.deleteAccount(input);
    if (result.ok) {
      // 서버에서는 이미 탈퇴했다. 기기 토큰을 못 지워도 실패로 돌리지 않고 남은 토큰은 다음 요청 거부로 정리된다
      await this.#tokenStore.clear().catch((error: unknown) => {
        this.#logger.warn(AUTH_LOG_EVENT.LOCAL_SESSION_CLEAR_FAILED, {
          error: getErrorMessage(error),
        });
      });
    }
    return result;
  };

  // 저장이 시작되기 전에는 마지막 시도가, 시작된 뒤에는 그 계정이 세션을 소유한다.
  #signIn = async (
    request: (isCurrent: () => boolean) => Promise<Result<AuthTokens, SignInError>>,
  ) => {
    const epoch = this.#sessionEpoch.current();
    if (this.#committedEpoch === epoch) {
      return cancelledLogin();
    }
    const attempt = ++this.#latestAttempt;
    const isCurrent = () =>
      this.#latestAttempt === attempt && this.#sessionEpoch.current() === epoch;
    try {
      const result = await request(isCurrent);
      if (!isCurrent()) {
        return cancelledLogin();
      }
      if (!result.ok) {
        return result;
      }
      this.#committedEpoch = epoch;
      const { accessToken, refreshToken, accountRestored } = result.value;
      await this.#tokenStore.save({ accessToken, refreshToken });
      if (!isCurrent()) {
        return cancelledLogin();
      }
      return ok({ accountRestored, isSignUp: AuthTokensPolicy.isSignUp(result.value) });
    } catch (error) {
      if (!isCurrent()) {
        return cancelledLogin();
      }
      this.#committedEpoch = null;
      throw error;
    }
  };

  #openOAuth = async (
    provider: OAuthStartProvider,
    mode: OAuthStartMode,
  ): Promise<Result<ExchangeCodeInput, BusinessError>> => {
    const session = await this.#socialAuth.openOAuthSession({
      startPath: `v1/auth/${provider}/start`,
      callbackPath: `auth/${provider}`,
      params: { mode },
    });

    return match(session)
      .returnType<Result<ExchangeCodeInput, BusinessError>>()
      .with({ type: 'success' }, ({ url, queryParams, codeVerifier }) => {
        const code = findOAuthCode(url, queryParams);
        if (code) {
          return ok({ code, codeVerifier });
        }
        // 서버가 실어 보낸 오류 코드면 errors 카탈로그의 문구를 쓴다. 빈 문자열은 오류가 없는 것으로 본다
        if (queryParams.error || queryParams.error_description) {
          return fail(new BusinessError(queryParams.error ?? AUTH_ERROR_CODE.PROVIDER_ERROR));
        }
        return fail(new BusinessError(AUTH_ERROR_CODE.NO_CODE_RECEIVED));
      })
      .with({ type: 'cancelled' }, () => cancelledLogin())
      .with({ type: 'failed' }, () => fail(new BusinessError(AUTH_ERROR_CODE.UNKNOWN)))
      .exhaustive();
  };

  #signInWithApple = async (): Promise<Result<AppleCredential, BusinessError>> => {
    const result = await this.#socialAuth.signInWithApple();

    return match(result)
      .returnType<Result<AppleCredential, BusinessError>>()
      .with({ type: 'success' }, (credential) => ok(credential))
      .with({ type: 'cancelled' }, () => cancelledLogin())
      .with({ type: 'no-token' }, () => fail(new BusinessError(AUTH_ERROR_CODE.APPLE_NO_TOKEN)))
      .with({ type: 'invalid-response' }, () =>
        fail(new BusinessError(AUTH_ERROR_CODE.APPLE_INVALID_RESPONSE)),
      )
      .with({ type: 'unavailable' }, () =>
        fail(new BusinessError(AUTH_ERROR_CODE.APPLE_UNAVAILABLE)),
      )
      .with({ type: 'failed' }, () => fail(new BusinessError(AUTH_ERROR_CODE.UNKNOWN)))
      .exhaustive();
  };
}
