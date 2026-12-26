import { z } from 'zod';

import { oauthProviderSchema, type OAuthProvider } from './oauth.model';

const linkedAccountSchema = z.object({
  provider: oauthProviderSchema,
  linked: z.boolean(),
});
export type LinkedAccount = z.infer<typeof linkedAccountSchema>;

const linkedAccountsSchema = z.object({
  accounts: z.array(linkedAccountSchema),
  canUnlink: z.boolean(),
});
export type LinkedAccounts = z.infer<typeof linkedAccountsSchema>;

export const LinkedAccountsPolicy = {
  countLinkedAccounts({ accounts }: LinkedAccounts): number {
    return accounts.filter((account) => account.linked).length;
  },

  isProviderLinked({ accounts }: LinkedAccounts, provider: OAuthProvider): boolean {
    return accounts.some((account) => account.provider === provider && account.linked);
  },

  /** 끊으면 로그인할 방법이 없어지는 계정. 끊을 수 있는지는 서버(canUnlink)가 정한다 */
  isLastLoginMethod(linkedAccounts: LinkedAccounts, provider: OAuthProvider): boolean {
    return this.isProviderLinked(linkedAccounts, provider) && !linkedAccounts.canUnlink;
  },
};
