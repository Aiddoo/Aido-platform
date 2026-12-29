import {
  AI_REPORT_TYPES,
  AI_SUGGESTION_ANALYSIS_STATES,
  INQUIRY_CATEGORY,
  INVITE_FRIENDSHIP,
  NUDGE_REPLY_KINDS,
  PROFILE_ICON_KEYS,
  REDEEM_OUTCOME,
  SUGGESTION_ACTIONS,
  TODO_COMMENT_SORT,
  USER_REPORT_REASONS,
  USER_REPORT_TARGET_TYPES,
  WEATHER_ALERT_SEVERITIES,
  WEATHER_RESCHEDULE_REASONS,
  WEEKLY_ACHIEVEMENT_BADGES,
} from '@aido/api/vocabulary';
import type { GaReservedPurchaseEventName } from '@src/core/observability/telemetry-keys';
import { COACHMARK_KINDS } from '@src/shared/constants/coachmark-kinds';
import { RELEASE_ID } from '@src/shared/constants/release-id';
import { RELEASE_1_19_0_STEPS, RELEASE_2_0_0_STEPS } from '@src/shared/constants/release-steps';
import { completionRateSchema } from '@src/shared/domains/completion-rate.model';
import { planTypeSchema } from '@src/shared/domains/plan-type.model';
import { z } from 'zod';

import {
  analyticsSourceSchema,
  analyticsViewTabSchema,
  suggestionActionSourceSchema,
  whatsNewSourceSchema,
} from '../event-vocabulary';
import { FEATURE_KEYS } from '../feature-key';
import {
  authLoginFailedSchema,
  authMethodSchema,
  authPasswordResetStepSchema,
  authProviderSchema,
  authSignUpStepSchema,
  emailVerificationSchema,
  profileFieldSchema,
  sessionExpiredSchema,
} from './auth-analytics-payload.schema';
import {
  deviceTimezoneChangedSchema,
  notificationCenterOpenedSchema,
  pushNotificationOpenedSchema,
  pushPermissionPromptSchema,
  pushPermissionRequestedSchema,
  pushPermissionSettingsSchema,
  todoReminderActionSchema,
} from './notification-analytics-payload.schema';
import { settingsChangedSchema } from './settings-analytics-payload.schema';
import {
  limitReachedSchema,
  planSelectedSchema,
  premiumFeatureSchema,
  premiumGateSchema,
  premiumGateShownSchema,
  premiumQuickstartSchema,
  purchaseFailedReasonSchema,
} from './subscription-analytics-payload.schema';
import {
  categoryCreatedSchema,
  categoryTodoCountSchema,
  todoCountSchema,
  todoCreatedSchema,
  todoEditedSchema,
  todoIdSchema,
  todoImportCompletedSchema,
  todoImportCreatedSchema,
  todoImportFailedSchema,
  todoImportResumeSchema,
  todoImportStepSchema,
  todoItemSchema,
  todoSeriesSchema,
} from './todo-analytics-payload.schema';
import {
  voiceCaptureFailedSchema,
  voiceCaptureFinishedSchema,
  voiceCaptureResumedSchema,
  voiceCaptureStartedSchema,
  voiceCaptureStartSchema,
  voiceDurationBucketSchema,
  voiceLocaleSchema,
  voiceOfflineModelSchema,
  voicePermissionSchema,
  voicePlanAppliedSchema,
  voicePlanFailedSchema,
  voicePlanGeneratedSchema,
  voiceRecognizerSchema,
} from './voice-analytics-payload.schema';

export const analyticsScreenNameSchema = z.templateLiteral([
  '/',
  z.string().regex(/^[a-zA-Z0-9_+./[\]-]*$/u),
]);
const screenSchema = z.strictObject({ screen_name: analyticsScreenNameSchema });
const fromSettingsSchema = z.strictObject({ source: analyticsSourceSchema.extract(['settings']) });
const fromFeedCardSchema = z.strictObject({ source: analyticsSourceSchema.extract(['feed_card']) });
const fromCompletionSheetSchema = z.strictObject({
  source: analyticsSourceSchema.extract(['completion_sheet']),
});
const consentPromptSchema = z.strictObject({ is_renewal: z.boolean() });
const todoCommentSchema = todoIdSchema.extend({ is_reply: z.boolean() });
const campaignIdSchema = z.string().regex(/^[a-zA-Z0-9._-]+$/u);
const productIdSchema = z.string().regex(/^[a-zA-Z0-9.$_:-]+$/u);
const featureSchema = z.enum(FEATURE_KEYS);
const featureHubSchema = z.strictObject({
  campaign_id: campaignIdSchema,
  source: whatsNewSourceSchema,
});
const releaseIdSchema = z.enum(RELEASE_ID);
const whatsNewStepSchema = z.enum([...RELEASE_2_0_0_STEPS, ...RELEASE_1_19_0_STEPS, 'list']);
const whatsNewReleaseSchema = z.strictObject({
  release_id: releaseIdSchema,
  source: whatsNewSourceSchema,
});
const coachmarkSchema = z.strictObject({ kind: z.enum(COACHMARK_KINDS) });
const badgeTypeSchema = z.enum(WEEKLY_ACHIEVEMENT_BADGES);
const badgeWeekSchema = z.strictObject({
  badge_type: badgeTypeSchema,
  year: z.int(),
  week: z.int(),
});
const weatherReasonSchema = z.enum(WEATHER_RESCHEDULE_REASONS);
const weatherRescheduledSchema = z.strictObject({
  moved_count: z.int().nonnegative(),
  reason: weatherReasonSchema,
});

export const analyticsEventSchemas = {
  feature_action_success: z.tuple([
    z.strictObject({ campaign_id: campaignIdSchema, feature: featureSchema }),
  ]),
  local_day_changed: z.tuple([
    z.strictObject({ trigger: z.enum(['midnight_timer', 'foreground', 'calendar_change']) }),
  ]),
  offline_banner_shown: z.tuple([]),
  view_tab_changed: z.tuple([screenSchema.extend({ view: analyticsViewTabSchema })]),
  error_fallback_retry_tapped: z.tuple([screenSchema]),

  app_update_store_opened: z.tuple([fromSettingsSchema]),
  feature_hub_impression: z.tuple([featureHubSchema]),
  feature_hub_dismissed: z.tuple([featureHubSchema]),
  feature_card_cta: z.tuple([featureHubSchema.extend({ feature: featureSchema })]),
  whats_new_step_viewed: z.tuple([
    whatsNewReleaseSchema.extend({ step: whatsNewStepSchema, index: z.int().nonnegative() }),
  ]),
  whats_new_completed: z.tuple([whatsNewReleaseSchema]),
  whats_new_cta_pressed: z.tuple([
    z.strictObject({ release_id: releaseIdSchema, step: whatsNewStepSchema }),
  ]),

  activation_completed: z.tuple([z.strictObject({ days_since_signup: z.int().nonnegative() })]),
  coachmark_shown: z.tuple([coachmarkSchema]),
  coachmark_dismissed: z.tuple([coachmarkSchema]),
  store_review_requested: z.tuple([
    z.strictObject({ moment: z.enum(['all_todos_done', 'paw_print_celebration']) }),
  ]),
  widget_opened: z.tuple([z.strictObject({ destination: z.enum(['todo', 'feed', 'add_todo']) })]),

  auth_login: z.tuple([authMethodSchema]),
  auth_login_failed: z.tuple([authLoginFailedSchema]),
  auth_signup: z.tuple([authMethodSchema]),
  auth_signup_step_viewed: z.tuple([authSignUpStepSchema]),
  auth_email_verified: z.tuple([emailVerificationSchema]),
  auth_email_verification_resent: z.tuple([emailVerificationSchema]),
  auth_password_reset_step_viewed: z.tuple([authPasswordResetStepSchema]),
  auth_password_reset_requested: z.tuple([]),
  auth_password_reset_completed: z.tuple([]),
  auth_password_changed: z.tuple([]),
  auth_logout: z.tuple([]),
  auth_social_linked: z.tuple([authProviderSchema]),
  auth_social_unlinked: z.tuple([authProviderSchema]),
  auth_account_deleted: z.tuple([]),
  session_expired: z.tuple([sessionExpiredSchema]),
  settings_changed: z.tuple([settingsChangedSchema]),
  profile_edited: z.tuple([z.strictObject({ field: profileFieldSchema })]),
  ai_data_sharing_consent_changed: z.tuple([z.strictObject({ agreed: z.boolean() })]),
  ai_consent_prompt_shown: z.tuple([consentPromptSchema]),
  ai_consent_prompt_dismissed: z.tuple([consentPromptSchema]),
  marketing_opted_in: z.tuple([fromSettingsSchema]),
  marketing_opted_out: z.tuple([fromSettingsSchema]),

  subscription_started: z.tuple([planSelectedSchema.extend({ product_id: productIdSchema })]),
  subscription_restored: z.tuple([]),
  subscription_restore_failed: z.tuple([z.strictObject({ reason: purchaseFailedReasonSchema })]),
  subscription_management_opened: z.tuple([
    z.strictObject({ store: z.enum(['app_store', 'play_store']) }),
  ]),
  premium_gate_shown: z.tuple([premiumGateShownSchema]),
  premium_gate_cta_tapped: z.tuple([premiumGateShownSchema]),
  premium_upsell_dismissed: z.tuple([premiumGateSchema]),
  paywall_viewed: z.tuple([
    z.strictObject({
      view: z.enum(['status', 'plans']),
      feature: premiumFeatureSchema.exactOptional(),
    }),
  ]),
  paywall_plan_selected: z.tuple([planSelectedSchema]),
  checkout_step_viewed: z.tuple([z.strictObject({ step: z.enum(['status', 'welcome']) })]),
  premium_quickstart_tapped: z.tuple([premiumQuickstartSchema]),
  paywall_benefit_viewed: z.tuple([
    z.strictObject({ feature: premiumFeatureSchema, index: z.int().positive() }),
  ]),
  plan_comparison_term_opened: z.tuple([z.strictObject({ feature: premiumFeatureSchema })]),
  trial_timeline_viewed: z.tuple([z.strictObject({ plan_type: planTypeSchema })]),
  purchase_failed: z.tuple([planSelectedSchema.extend({ reason: purchaseFailedReasonSchema })]),
  purchase_cancelled: z.tuple([planSelectedSchema]),
  limit_reached_shown: z.tuple([limitReachedSchema]),
  limit_reached_cta_tapped: z.tuple([premiumGateSchema]),

  push_notification_opened: z.tuple([pushNotificationOpenedSchema]),
  todo_reminder_action_tapped: z.tuple([todoReminderActionSchema]),
  notification_center_opened: z.tuple([notificationCenterOpenedSchema]),
  marketing_push_opted_out: z.tuple([
    z.strictObject({ source: analyticsSourceSchema.extract(['push_action', 'settings']) }),
  ]),
  marketing_push_opted_in: z.tuple([
    z.strictObject({ source: analyticsSourceSchema.extract(['completion_sheet', 'settings']) }),
  ]),
  marketing_push_prompt_shown: z.tuple([fromCompletionSheetSchema]),
  marketing_push_prompt_dismissed: z.tuple([fromCompletionSheetSchema]),
  push_permission_prompt_shown: z.tuple([pushPermissionPromptSchema]),
  push_permission_prompt_dismissed: z.tuple([pushPermissionPromptSchema]),
  push_permission_requested: z.tuple([pushPermissionRequestedSchema]),
  push_permission_settings_opened: z.tuple([pushPermissionSettingsSchema]),
  device_timezone_changed: z.tuple([deviceTimezoneChangedSchema]),

  todo_created: z.tuple([todoCreatedSchema]),
  todo_batch_created: z.tuple([todoCountSchema]),
  todo_completed: z.tuple([todoIdSchema.extend({ is_completed: z.boolean() })]),
  todo_deleted: z.tuple([todoIdSchema]),
  todo_undo_completed: z.tuple([
    todoCountSchema.extend({ kind: z.enum(['delete', 'reschedule']) }),
  ]),
  todo_carry_over_completed: z.tuple([todoCountSchema]),
  todo_carry_over_dismissed: z.tuple([]),
  todo_edited: z.tuple([todoEditedSchema]),
  todo_series_edited: z.tuple([todoSeriesSchema]),
  todo_series_deleted: z.tuple([todoSeriesSchema]),
  todo_series_stopped: z.tuple([]),
  todo_item_added: z.tuple([todoIdSchema]),
  todo_item_completed: z.tuple([todoItemSchema.extend({ is_completed: z.boolean() })]),
  todo_item_updated: z.tuple([todoItemSchema]),
  todo_item_deleted: z.tuple([todoItemSchema]),
  todo_item_reordered: z.tuple([todoIdSchema]),
  todo_search_result_tapped: z.tuple([z.strictObject({ result_count: z.int().nonnegative() })]),
  todo_reordered: z.tuple([z.strictObject({ source: analyticsSourceSchema.extract(['feed']) })]),

  category_created: z.tuple([categoryCreatedSchema]),
  category_updated: z.tuple([z.strictObject({ field: z.enum(['name', 'color']) })]),
  category_delete_sheet_viewed: z.tuple([
    categoryTodoCountSchema.extend({ has_series: z.boolean() }),
  ]),
  category_delete_cancelled: z.tuple([categoryTodoCountSchema]),
  category_deleted: z.tuple([
    categoryTodoCountSchema.extend({ todo_handling: z.enum(['move', 'delete', 'empty']) }),
  ]),
  category_reordered: z.tuple([fromSettingsSchema]),

  todo_import_entry_shown: z.tuple([fromFeedCardSchema]),
  todo_import_entry_tapped: z.tuple([
    z.strictObject({ source: analyticsSourceSchema.extract(['feed_card', 'mypage']) }),
  ]),
  todo_import_entry_dismissed: z.tuple([fromFeedCardSchema]),
  todo_import_step_viewed: z.tuple([todoImportStepSchema]),
  todo_import_permission_requested: z.tuple([
    z.strictObject({ status: z.enum(['granted', 'denied', 'undetermined']) }),
  ]),
  todo_import_created: z.tuple([todoImportCreatedSchema]),
  todo_import_completed: z.tuple([todoImportCompletedSchema]),
  todo_import_failed: z.tuple([todoImportFailedSchema]),
  todo_import_resume_requested: z.tuple([todoImportResumeSchema]),
  todo_import_cancel_completed: z.tuple([]),
  todo_import_undo_requested: z.tuple([]),

  todo_comment_created: z.tuple([todoCommentSchema.extend({ chain_size: z.int().positive() })]),
  todo_comment_updated: z.tuple([todoCommentSchema]),
  todo_comment_deleted: z.tuple([todoCommentSchema]),
  todo_comment_liked: z.tuple([
    todoIdSchema.extend({ is_liked: z.boolean(), via: z.enum(['button', 'double_tap']) }),
  ]),
  todo_comment_sorted: z.tuple([todoIdSchema.extend({ sort: z.enum(TODO_COMMENT_SORT) })]),
  todo_comment_replies_expanded: z.tuple([
    todoIdSchema.extend({ loaded_count: z.int().nonnegative() }),
  ]),
  todo_comment_reply_started: z.tuple([
    todoIdSchema.extend({ target: z.enum(['comment', 'reply']) }),
  ]),
  todo_comment_hint_dismissed: z.tuple([
    z.strictObject({ kind: z.literal('double_tap'), reason: z.enum(['close', 'used']) }),
  ]),

  ai_suggestion_acted: z.tuple([
    z.strictObject({ action: z.enum(SUGGESTION_ACTIONS), source: suggestionActionSourceSchema }),
  ]),
  ai_suggestions_viewed: z.tuple([
    z.strictObject({
      state: z.enum(AI_SUGGESTION_ANALYSIS_STATES),
      suggestion_count: z.int().nonnegative(),
    }),
  ]),
  ai_suggestion_analysis_requested: z.tuple([
    z.strictObject({ source: analyticsSourceSchema.extract(['suggestions_screen']) }),
  ]),
  ai_report_viewed: z.tuple([
    z.strictObject({ report_id: z.int(), report_type: z.enum(AI_REPORT_TYPES) }),
  ]),
  ai_report_chart_tapped: z.tuple([
    z.strictObject({
      chart: z.enum([
        'daily_completions',
        'completion_hours',
        'completion_trend',
        'this_week_record',
      ]),
    }),
  ]),
  badge_summary_viewed: z.tuple([
    z.strictObject({
      badge_type: badgeTypeSchema,
      completion_rate: completionRateSchema,
      week_label: z.templateLiteral([z.int(), '-W', z.int()]),
    }),
  ]),
  badge_item_tapped: z.tuple([badgeWeekSchema.extend({ completion_rate: completionRateSchema })]),
  badge_share_attempted: z.tuple([badgeWeekSchema]),
  cat_badge_tapped: z.tuple([
    z.strictObject({ cat_badge_id: z.enum(PROFILE_ICON_KEYS), is_met: z.boolean() }),
  ]),
  badge_empty_cta_tapped: z.tuple([]),
  badge_opened_from_notification: z.tuple([]),

  friend_request_sent: z.tuple([]),
  friend_request_cancelled: z.tuple([]),
  friend_request_accepted: z.tuple([]),
  friend_request_rejected: z.tuple([]),
  friend_removed: z.tuple([]),
  friend_reordered: z.tuple([]),
  friend_search_submitted: z.tuple([
    z.strictObject({ query_length_bucket: z.enum(['2_3', '4_7', '8_plus']) }),
  ]),
  friend_strip_hint_dismissed: z.tuple([z.strictObject({ hint: z.enum(['invite', 'search']) })]),
  invite_link_shared: z.tuple([
    z.strictObject({ channel: z.enum(['kakao', 'copy_link', 'copy_code', 'system']) }),
  ]),
  invite_entry_tapped: z.tuple([
    z.strictObject({
      entry: z.enum([
        'friends_empty',
        'friends_list',
        'friend_strip_empty',
        'friend_limit_dialog',
        'friend_search',
        'mypage_card',
        'activation_checklist',
        'all_done_banner',
      ]),
    }),
  ]),
  invite_link_opened: z.tuple([
    z.strictObject({
      source: analyticsSourceSchema.extract([
        'universal_link',
        'app_scheme',
        'kakao',
        'install_referrer',
        'code_entry',
      ]),
    }),
  ]),
  invite_redeemed: z.tuple([
    z.strictObject({
      outcome: z.enum(REDEEM_OUTCOME),
      friendship: z.enum({ ...INVITE_FRIENDSHIP, NONE: 'NONE' }),
    }),
  ]),
  invite_redeem_failed: z.tuple([
    z.strictObject({
      reason: z.enum([
        'invalid_code',
        'not_found',
        'rotated',
        'self',
        'already_redeemed',
        'disabled',
        'friend_limit',
        'blocked',
        'unknown',
      ]),
    }),
  ]),
  user_blocked: z.tuple([]),
  user_unblocked: z.tuple([]),
  content_reported: z.tuple([
    z.strictObject({
      target_type: z.enum(USER_REPORT_TARGET_TYPES),
      reason: z.enum(USER_REPORT_REASONS),
    }),
  ]),
  nudge_sent: z.tuple([]),
  nudge_replied: z.tuple([z.strictObject({ reply_kind: z.enum(NUDGE_REPLY_KINDS) })]),
  nudge_thanks_sent: z.tuple([z.strictObject({ recipient_count: z.int().nonnegative() })]),
  remind_nudge_sent: z.tuple([]),

  memo_export_opened: z.tuple([z.strictObject({ memo_count: z.int().nonnegative() })]),
  support_inquiry_submitted: z.tuple([z.strictObject({ category: z.enum(INQUIRY_CATEGORY) })]),

  voice_capture_start_tapped: z.tuple([voiceCaptureStartSchema]),
  voice_permission_requested: z.tuple([voicePermissionSchema]),
  voice_capture_started: z.tuple([voiceCaptureStartedSchema]),
  voice_capture_finished: z.tuple([voiceCaptureFinishedSchema]),
  voice_capture_failed: z.tuple([voiceCaptureFailedSchema]),
  voice_capture_resumed: z.tuple([voiceCaptureResumedSchema]),
  voice_capture_locale_changed: z.tuple([voiceLocaleSchema]),
  voice_recognizer_stalled: z.tuple([voiceRecognizerSchema]),
  voice_offline_model_requested: z.tuple([voiceOfflineModelSchema]),
  voice_note_deleted: z.tuple([z.strictObject({ is_digested: z.boolean() })]),
  voice_note_key_point_played: z.tuple([
    z.strictObject({ position_bucket: voiceDurationBucketSchema }),
  ]),
  voice_plan_generated: z.tuple([voicePlanGeneratedSchema]),
  voice_plan_failed: z.tuple([voicePlanFailedSchema]),
  voice_plan_applied: z.tuple([voicePlanAppliedSchema]),

  weather_location_permission_result: z.tuple([
    z.strictObject({ result: z.enum(['granted', 'needs_permission', 'denied']) }),
  ]),
  weather_alert_opened: z.tuple([z.strictObject({ severity: z.enum(WEATHER_ALERT_SEVERITIES) })]),
  weather_reschedule_opened: z.tuple([todoCountSchema.extend({ reason: weatherReasonSchema })]),
  weather_reschedule_applied: z.tuple([weatherRescheduledSchema]),
  weather_reschedule_undone: z.tuple([weatherRescheduledSchema]),
  weather_todo_suggestion_opened: z.tuple([
    z.strictObject({ reason: z.enum(['rain_later', 'clear']) }),
  ]),
  weather_opened: z.tuple([
    z.strictObject({ entry: z.enum(['feed_badge', 'notification', 'other']) }),
  ]),
  weather_briefing_shown: z.tuple([
    z.strictObject({
      kind: z.enum([
        'rainy',
        'stormy',
        'snowy',
        'hot',
        'rain_later',
        'clear',
        'tomorrow_morning',
        'dry',
        'no_scheduled_todos',
      ]),
    }),
  ]),
  weather_location_registered: z.tuple([
    z.strictObject({ result: z.enum(['located', 'denied', 'unavailable']) }),
  ]),
  weather_report_failed: z.tuple([
    z.strictObject({ cause: z.enum(['no_location', 'provider_unavailable', 'offline', 'other']) }),
  ]),
} satisfies Record<string, z.ZodType<[] | [Record<string, string | number | boolean>]>> &
  Partial<Record<GaReservedPurchaseEventName, never>>;

type EventCatalog = typeof analyticsEventSchemas;
export type AppEventName = keyof EventCatalog;
export type AppEventParams<Name extends AppEventName> = z.input<EventCatalog[Name]>[0];
export type TrackArguments = {
  [Event in AppEventName]: [eventName: Event, ...params: z.input<EventCatalog[Event]>];
}[AppEventName];

export type InviteEntrySource = AppEventParams<'invite_entry_tapped'>['entry'];
export type WhatsNewStep = AppEventParams<'whats_new_step_viewed'>['step'];
export type ReportChart = AppEventParams<'ai_report_chart_tapped'>['chart'];
export type LocalDateChangeTrigger = AppEventParams<'local_day_changed'>['trigger'];
export type SuggestionActionSource = AppEventParams<'ai_suggestion_acted'>['source'];
