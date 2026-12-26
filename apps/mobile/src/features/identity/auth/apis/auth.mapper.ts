import type {
  AppleMobileCallbackInput,
  LinkedAccount as LinkedAccountDto,
  LinkedAccountsResponse,
  LinkSocialAccountInput,
  LoginInput,
} from '@aido/api/contracts/auth/v1';
import type { AppleSignInResult } from '@src/core/ports/social-auth-gateway';

import type { AuthTokens } from '../domains/auth-tokens.model';
import { type RegisterResult } from '../domains/auth.model';
import { type LinkedAccount, type LinkedAccounts } from '../domains/linked-accounts.model';
import type { RegisterInput } from '../schemas/auth-request.schema';
import {
  type AuthTokensEnvelope,
  refreshEnvelopeSchema,
  type RegisterEnvelope,
} from '../schemas/auth-response.schema';
import type { SignUpFormValues } from '../schemas/sign-up-form.schema';

type AppleCredential = Extract<AppleSignInResult, { type: 'success' }>;
export type SessionDeviceType = NonNullable<LoginInput['deviceType']>;

type AgreedSignUpFormValues = Omit<SignUpFormValues, 'termsAgreed' | 'privacyAgreed'> & {
  termsAgreed: true;
  privacyAgreed: true;
};

/** 혜택·소식 동의 하나를 마케팅 정보·광고성 푸시 동의 둘로 나눠 보낸다 */
export function toRegisterRequest({
  isMarketingAgreed,
  ...values
}: AgreedSignUpFormValues): RegisterInput {
  return { ...values, marketingAgreed: isMarketingAgreed, marketingPushAgreed: isMarketingAgreed };
}

export function toEmailLoginRequest(
  { email, password }: Pick<LoginInput, 'email' | 'password'>,
  deviceType: SessionDeviceType,
): LoginInput {
  return { email, password, deviceType };
}

/** Apple은 이름을 처음 로그인에만 준다. 없으면 보내지 않는다 */
export function toAppleSignInRequest(
  { identityToken, nonce, givenName }: AppleCredential,
  deviceType: SessionDeviceType,
): AppleMobileCallbackInput {
  return { idToken: identityToken, nonce, userName: givenName ?? undefined, deviceType };
}

export function toAppleLinkRequest({
  identityToken,
  nonce,
}: AppleCredential): LinkSocialAccountInput {
  return { provider: 'APPLE', idToken: identityToken, nonce };
}

export function toAuthTokens(dto: AuthTokensEnvelope): AuthTokens {
  return {
    userId: dto.userId,
    accessToken: dto.accessToken,
    refreshToken: dto.refreshToken,
    accountRestored: dto.accountRestored,
    isNewUser: dto.isNewUser ?? null,
  };
}

export function toRegisterResult(dto: RegisterEnvelope): RegisterResult {
  return { isEmailSent: dto.emailSent };
}

function toLinkedAccount(dto: LinkedAccountDto): LinkedAccount {
  return {
    provider: dto.provider,
    linked: dto.linked,
  };
}

export function toLinkedAccounts(dto: LinkedAccountsResponse): LinkedAccounts {
  return {
    accounts: dto.accounts.map(toLinkedAccount),
    canUnlink: dto.canUnlink,
  };
}

/** refresh 응답 본문에서 새 토큰 쌍을 읽는다. 계약과 다르면 null */
export function parseRefreshTokens(
  json: unknown,
): { accessToken: string; refreshToken: string } | null {
  const parsed = refreshEnvelopeSchema.safeParse(json);
  return parsed.success
    ? { accessToken: parsed.data.data.accessToken, refreshToken: parsed.data.data.refreshToken }
    : null;
}
