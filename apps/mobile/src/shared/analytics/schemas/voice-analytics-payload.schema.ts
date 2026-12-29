import { SPEECH_ERROR_CODES, SPEECH_LOCALES } from '@aido/api/vocabulary';
import { z } from 'zod';

import { analyticsSourceSchema } from '../event-vocabulary';

export const voiceNoteEntrySchema = z.enum([
  'quick_voice_upgrade',
  'feed_voice_button',
  'voice_note_list',
]);
const voiceCaptureModeSchema = z.enum(['quick', 'note']);
const voiceCaptureEntrySchema = z.enum(['add_todo_sheet', ...voiceNoteEntrySchema.options]);
const speechLocaleSchema = z.enum(SPEECH_LOCALES);
export const voiceDurationBucketSchema = z.enum(['lt_30s', '30s_3m', '3m_10m', '10m_30m']);
const voicePlanSourceSchema = analyticsSourceSchema.extract([
  'quick_voice',
  'quick_text',
  'voice_note',
]);

export const voiceCaptureStartSchema = z.strictObject({
  mode: voiceCaptureModeSchema,
  entry: voiceCaptureEntrySchema,
});
export const voicePermissionSchema = z.strictObject({
  mode: voiceCaptureModeSchema,
  status: z.enum(['granted', 'denied']),
});
export const voiceRecognizerSchema = z.strictObject({
  mode: voiceCaptureModeSchema,
  on_device: z.boolean(),
});
export const voiceLocaleSchema = voiceRecognizerSchema.extend({ locale: speechLocaleSchema });
export const voiceCaptureStartedSchema = voiceCaptureStartSchema.extend({
  locale: speechLocaleSchema,
  on_device: z.boolean(),
});
export const voiceCaptureFinishedSchema = z.strictObject({
  mode: voiceCaptureModeSchema,
  outcome: z.enum(['completed', 'cancelled', 'empty', 'upgraded']),
  duration_bucket: voiceDurationBucketSchema,
  pause_count: z.int().nonnegative(),
});
export const voiceCaptureFailedSchema = z.strictObject({
  mode: voiceCaptureModeSchema,
  reason: z.enum([...SPEECH_ERROR_CODES, 'preparing-timeout', 'restart-loop']),
});
export const voiceCaptureResumedSchema = z.strictObject({
  mode: voiceCaptureModeSchema,
  cause: z.enum(['app_background', 'interrupted', 'user', 'limit', 'storage_full']),
});
export const voiceOfflineModelSchema = z.strictObject({
  locale: speechLocaleSchema,
  result: z.enum(['downloaded', 'scheduled', 'dialog-opened', 'unavailable', 'declined']),
});
export const voicePlanGeneratedSchema = z.strictObject({
  source: voicePlanSourceSchema,
  todo_count: z.int().nonnegative(),
  duplicate_count: z.int().nonnegative(),
  charged: z.boolean(),
});
export const voicePlanFailedSchema = z.strictObject({
  source: voicePlanSourceSchema,
  cause: z.enum([
    'network',
    'consent-required',
    'limit',
    'too-long',
    'in-progress',
    'rejected',
    'key-conflict',
    'ai-unavailable',
    'unknown',
  ]),
});
export const voicePlanAppliedSchema = z.strictObject({
  source: voicePlanSourceSchema,
  todo_count: z.int().nonnegative(),
  skipped_count: z.int().nonnegative(),
});

export type VoiceCaptureMode = z.input<typeof voiceCaptureModeSchema>;
export type VoiceNoteEntry = z.input<typeof voiceNoteEntrySchema>;
export type VoiceCaptureEntry = z.input<typeof voiceCaptureEntrySchema>;
export type VoiceCaptureOutcome = z.input<typeof voiceCaptureFinishedSchema>['outcome'];
export type VoiceDurationBucket = z.input<typeof voiceDurationBucketSchema>;
export type VoicePlanAnalyticsSource = z.input<typeof voicePlanSourceSchema>;
