import { OAUTH_MODES, OAUTH_PROVIDERS } from '@aido/api/vocabulary';
import { oauthProviderSlugSchema } from '@src/shared/domains/oauth-provider-slug.model';
import { z } from 'zod';

export const oauthProviderSchema = z.enum(OAUTH_PROVIDERS);
export type OAuthProvider = z.infer<typeof oauthProviderSchema>;

export type OAuthProviderSlug = z.infer<typeof oauthProviderSlugSchema>;

const oauthStartProviderSchema = oauthProviderSlugSchema.exclude(['apple']);
export type OAuthStartProvider = z.infer<typeof oauthStartProviderSchema>;
const oauthStartModeSchema = z.enum(OAUTH_MODES);
export type OAuthStartMode = z.infer<typeof oauthStartModeSchema>;
