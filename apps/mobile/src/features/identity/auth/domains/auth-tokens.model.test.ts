import { defineFixture } from '@src/testing/fixture';

import { AuthTokensPolicy, authTokensSchema } from './auth-tokens.model';

const createAuthTokens = defineFixture(authTokensSchema, {
  userId: 'user-1',
  accessToken: 'access',
  refreshToken: 'refresh',
  accountRestored: false,
  isNewUser: null,
});

describe('AuthTokensPolicy', () => {
  describe('isSignUp', () => {
    it.each([
      [true, true],
      [false, false],
      [null, false],
    ])('서버가 새 계정(%s)이라고 알렸을 때 가입인지 %s다', (isNewUser, expected) => {
      // Given
      const tokens = createAuthTokens({ isNewUser });

      // When
      const result = AuthTokensPolicy.isSignUp(tokens);

      // Then
      expect(result).toBe(expected);
    });
  });
});
