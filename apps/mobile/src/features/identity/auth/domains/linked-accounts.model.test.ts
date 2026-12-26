import { type LinkedAccount, LinkedAccountsPolicy } from './linked-accounts.model';

function createLinkedAccount(overrides: Partial<LinkedAccount> = {}): LinkedAccount {
  return {
    provider: 'KAKAO',
    linked: true,
    ...overrides,
  };
}

describe('LinkedAccountsPolicy', () => {
  describe('countLinkedAccounts', () => {
    it('연결한 계정만 센다', () => {
      // Given
      const linkedAccounts = {
        accounts: [
          createLinkedAccount({ provider: 'KAKAO' }),
          createLinkedAccount({ provider: 'GOOGLE', linked: false }),
          createLinkedAccount({ provider: 'APPLE' }),
        ],
        canUnlink: true,
      };

      // When
      const result = LinkedAccountsPolicy.countLinkedAccounts(linkedAccounts);

      // Then
      expect(result).toBe(2);
    });
  });

  describe('isProviderLinked', () => {
    it.each([
      ['KAKAO', true],
      ['GOOGLE', false],
      ['NAVER', false],
    ] as const)('%s가 연결돼 있는지 %s다', (provider, expected) => {
      // Given
      const linkedAccounts = {
        accounts: [
          createLinkedAccount({ provider: 'KAKAO' }),
          createLinkedAccount({ provider: 'GOOGLE', linked: false }),
        ],
        canUnlink: false,
      };

      // When
      const result = LinkedAccountsPolicy.isProviderLinked(linkedAccounts, provider);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('isLastLoginMethod', () => {
    it.each([
      ['KAKAO', true],
      ['GOOGLE', false],
    ] as const)(
      '카카오만 연결했고 서버가 끊지 못한다고 하면 %s가 마지막 로그인 수단인지 %s다',
      (provider, expected) => {
        // Given
        const linkedAccounts = {
          accounts: [
            createLinkedAccount({ provider: 'KAKAO' }),
            createLinkedAccount({ provider: 'GOOGLE', linked: false }),
          ],
          canUnlink: false,
        };

        // When
        const result = LinkedAccountsPolicy.isLastLoginMethod(linkedAccounts, provider);

        // Then
        expect(result).toBe(expected);
      },
    );
  });
});
