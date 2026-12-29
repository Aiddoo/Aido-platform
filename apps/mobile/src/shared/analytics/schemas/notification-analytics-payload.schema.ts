import { notificationTypeSchema } from '@aido/api/common';
import { pushNotificationDataSchema } from '@aido/api/contracts/notification/v1';
import { NOTIFICATION_ACTION_TYPE, PUSH_PERMISSION_STATUS } from '@aido/api/vocabulary';
import { z } from 'zod';

import { analyticsSourceSchema } from '../event-vocabulary';

const notification = pushNotificationDataSchema.shape;
export const pushNotificationOpenedSchema = z.strictObject({
  type: z.enum([...notificationTypeSchema.options, 'UNKNOWN']),
  action: z.enum(NOTIFICATION_ACTION_TYPE),
  app_state: z.enum(['cold', 'background', 'foreground']),
  campaign_key: notification.campaignKey.unwrap().min(1).exactOptional(),
  variant_id: notification.variantId.unwrap().min(1).exactOptional(),
  purpose: notification.purpose.unwrap().exactOptional(),
});
export const notificationCenterOpenedSchema = z.strictObject({
  type: notificationTypeSchema,
  destination: z.enum(['none', 'route', 'browser', 'webview']),
});
export const todoReminderActionSchema = z.strictObject({
  action: z.enum(['complete', 'snooze']),
  outcome: z.enum(['succeeded', 'already_completed', 'not_found', 'failed']),
});
const pushPermissionSourceSchema = analyticsSourceSchema.extract([
  'onboarding',
  'todo_time',
  'feed_card',
  'settings',
  'paywall',
  'invite_welcome',
]);
export const pushPermissionSettingsSchema = z.strictObject({ source: pushPermissionSourceSchema });
export const pushPermissionPromptSchema = pushPermissionSettingsSchema.extend({
  step: z.enum(['ASK', 'REQUEST_SYSTEM', 'OPEN_SETTINGS', 'ENABLE_IN_APP', 'NONE']),
});
export const pushPermissionRequestedSchema = pushPermissionSettingsSchema.extend({
  status: z.enum(PUSH_PERMISSION_STATUS),
});
export const deviceTimezoneChangedSchema = z.strictObject({
  offset_bucket: z.enum(['same', 'under_3h', '3h_to_8h', '8h_plus']),
  notice_shown: z.boolean(),
});

export type PushPermissionPromptSource = z.input<typeof pushPermissionSourceSchema>;
export type TimezoneOffsetBucket = z.input<typeof deviceTimezoneChangedSchema>['offset_bucket'];
