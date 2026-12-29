import type { UpdateProfileInput } from '@aido/api/contracts/auth/v1';
import { SESSION_EXPIRED_REASONS } from '@src/core/observability/telemetry-event';
import { oauthProviderSlugSchema } from '@src/shared/domains/oauth-provider-slug.model';
import { z } from 'zod';

import { analyticsSourceSchema } from '../event-vocabulary';

export const authMethodSchema = z.strictObject({
  method: z.enum(['email', ...oauthProviderSlugSchema.options]),
});
export const authLoginFailedSchema = authMethodSchema.extend({
  reason: z.enum(['email_not_verified', 'invalid_credentials', 'network', 'rejected', 'unknown']),
});
export const authProviderSchema = z.strictObject({ provider: oauthProviderSlugSchema });
export const authSignUpStepSchema = z.strictObject({
  step: z.enum(['name', 'email', 'password', 'passwordConfirm', 'verification']),
});
export const authPasswordResetStepSchema = z.strictObject({
  step: z.enum(['email', 'verificationCode', 'newPassword', 'newPasswordConfirm']),
});
export const emailVerificationSchema = z.strictObject({
  source: analyticsSourceSchema.extract(['sign_up', 'login']),
});
export const sessionExpiredSchema = z.strictObject({
  reason: z.enum(SESSION_EXPIRED_REASONS),
});

export const profileFieldSchema = z.enum({
  name: 'name',
  profileImage: 'profileImage',
} as const satisfies { [Field in keyof UpdateProfileInput]-?: Field });
