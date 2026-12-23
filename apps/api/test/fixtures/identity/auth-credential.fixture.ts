import {
  type OAuthLoginResult,
  OAuthState,
  type OAuthStatePrimitives,
} from "#api/modules/identity/oauth-states/domain/oauth-state.aggregate";
import {
  Verification,
  type VerificationPrimitives,
} from "#api/modules/identity/verifications/domain/verification.aggregate";
import type { InMemoryLinkedAccountRow } from "#test/doubles/identity/in-memory-linked-accounts.repository";

import { AUTH_FIXTURE_NOW, AUTH_FIXTURE_USER_ID } from "./session.fixture.js";

export function createVerificationFixture(
  overrides: Partial<VerificationPrimitives> = {},
): Verification {
  return Verification.reconstitute({
    id: 1,
    userId: AUTH_FIXTURE_USER_ID,
    type: "EMAIL_VERIFY",
    tokenHash: "digest:123456",
    expiresAt: AUTH_FIXTURE_NOW.add({ minutes: 10 }),
    attempts: 0,
    usedAt: null,
    createdAt: AUTH_FIXTURE_NOW,
    ...overrides,
  });
}

export function createOAuthStateFixture(overrides: Partial<OAuthStatePrimitives> = {}): OAuthState {
  return OAuthState.reconstitute({
    id: 1,
    state: "oauth-state",
    provider: "GOOGLE",
    redirectUri: "aido://auth/callback",
    mode: "login",
    initiatingUserId: null,
    codeChallenge: null,
    expiresAt: AUTH_FIXTURE_NOW.add({ minutes: 10 }),
    progress: { kind: "pending" },
    ...overrides,
  });
}

export function createOAuthLoginResultFixture(
  overrides: Partial<OAuthLoginResult> = {},
): OAuthLoginResult {
  return {
    accessToken: "access-secret",
    refreshToken: "refresh-secret",
    userId: AUTH_FIXTURE_USER_ID,
    userName: null,
    profileImage: null,
    accountRestored: false,
    isNewUser: false,
    ...overrides,
  };
}

export function createLinkedAccountFixture(
  overrides: Partial<InMemoryLinkedAccountRow> = {},
): InMemoryLinkedAccountRow {
  return {
    id: 1,
    userId: AUTH_FIXTURE_USER_ID,
    provider: "CREDENTIAL",
    providerAccountId: overrides.userId ?? AUTH_FIXTURE_USER_ID,
    password: "digest:CorrectPassword1!",
    createdAt: AUTH_FIXTURE_NOW,
    ...overrides,
  };
}
