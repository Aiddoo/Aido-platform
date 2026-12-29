import { ACCOUNT_PROVIDERS } from '@aido/api/vocabulary';
import { z } from 'zod';

const accountProviderSchema = z.enum(ACCOUNT_PROVIDERS);
type AccountProvider = z.infer<typeof accountProviderSchema>;

const ACCOUNT_PROVIDER_SLUG = {
  credential: 'credential',
  apple: 'apple',
  google: 'google',
  kakao: 'kakao',
  naver: 'naver',
} as const satisfies { [Provider in AccountProvider as Lowercase<Provider>]: Lowercase<Provider> };

const authProviderSlugSchema = z.enum(ACCOUNT_PROVIDER_SLUG);
export const oauthProviderSlugSchema = authProviderSlugSchema.exclude(['credential']);
