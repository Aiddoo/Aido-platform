import { ErrorCode } from "@aido/api/errors";

import type { VerifiedProfile } from "#api/modules/identity/linked-accounts/application/ports/oauth-identity-provider.port";
import type { AccountProvider } from "#api/modules/identity/linked-accounts/domain/linked-accounts.constants";
import { ProviderAccountId } from "#api/modules/identity/linked-accounts/domain/provider-account-id.vo";
import { ApplicationException } from "#api/shared/application/application.exception";
import {
  type TestVerifiedProfile,
  toVerifiedProfile,
} from "#test/doubles/identity/stub-oauth-identity-provider";

export class FakeOAuthTokenVerifier {
  verify(provider: AccountProvider, token: string): Promise<VerifiedProfile> {
    switch (provider) {
      case "APPLE":
        return this.verifyAppleToken(token);
      case "GOOGLE":
        return this.verifyGoogleToken(token);
      case "KAKAO":
        return this.verifyKakaoToken(token);
      default:
        return this.verifyNaverToken(token);
    }
  }

  #shouldFail = false;
  #failureError: Error | null = null;

  #customProfiles: Map<string, VerifiedProfile> = new Map();

  #createDefaultProfile(provider: string, providerAccountId: string): VerifiedProfile {
    return {
      id: ProviderAccountId.reconstitute(`${provider.toLowerCase()}-${providerAccountId}`),
      email: `test-${provider.toLowerCase()}-${providerAccountId}@example.com`,
      emailVerified: true,
      name: `Test ${provider} User`,
    };
  }

  async verifyAppleToken(idToken: string): Promise<VerifiedProfile> {
    this.#checkFailure("APPLE");

    const customProfile = this.#customProfiles.get(`apple:${idToken}`);
    if (customProfile) {
      return customProfile;
    }

    return this.#createDefaultProfile("APPLE", `apple-${idToken.slice(0, 8)}`);
  }

  async verifyGoogleToken(idToken: string): Promise<VerifiedProfile> {
    this.#checkFailure("GOOGLE");

    const customProfile = this.#customProfiles.get(`google:${idToken}`);
    if (customProfile) {
      return customProfile;
    }

    return this.#createDefaultProfile("GOOGLE", `google-${idToken.slice(0, 8)}`);
  }

  async verifyKakaoToken(accessToken: string): Promise<VerifiedProfile> {
    this.#checkFailure("KAKAO");

    const customProfile = this.#customProfiles.get(`kakao:${accessToken}`);
    if (customProfile) {
      return customProfile;
    }

    return this.#createDefaultProfile("KAKAO", `kakao-${accessToken.slice(0, 8)}`);
  }

  async verifyNaverToken(accessToken: string): Promise<VerifiedProfile> {
    this.#checkFailure("NAVER");

    const customProfile = this.#customProfiles.get(`naver:${accessToken}`);
    if (customProfile) {
      return customProfile;
    }

    return this.#createDefaultProfile("NAVER", `naver-${accessToken.slice(0, 8)}`);
  }

  simulateFailure(error?: Error): void {
    this.#shouldFail = true;
    this.#failureError = error ?? null;
  }

  resetFailureSimulation(): void {
    this.#shouldFail = false;
    this.#failureError = null;
  }

  setCustomProfile(
    provider: "apple" | "google" | "kakao" | "naver",
    token: string,
    profile: TestVerifiedProfile,
  ): void {
    this.#customProfiles.set(`${provider}:${token}`, toVerifiedProfile(profile));
  }

  clearCustomProfiles(): void {
    this.#customProfiles.clear();
  }

  clear(): void {
    this.resetFailureSimulation();
    this.clearCustomProfiles();
  }

  #checkFailure(provider: "APPLE" | "GOOGLE" | "KAKAO" | "NAVER"): void {
    if (this.#shouldFail) {
      if (this.#failureError) {
        throw this.#failureError;
      }

      switch (provider) {
        case "APPLE":
          throw new ApplicationException(ErrorCode.APPLE_0352);
        case "GOOGLE":
          throw new ApplicationException(ErrorCode.GOOGLE_0402);
        case "KAKAO":
          throw new ApplicationException(ErrorCode.KAKAO_0301, {
            reason: "Token verification failed",
          });
        case "NAVER":
          throw new ApplicationException(ErrorCode.NAVER_0452);
      }
    }
  }
}
