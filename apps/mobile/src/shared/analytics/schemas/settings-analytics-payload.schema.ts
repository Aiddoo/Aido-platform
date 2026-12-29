import { updatePreferenceSchema } from '@aido/api/contracts/user-preference/v1';
import { PROFILE_ICON_KEYS, TIME_FORMATS } from '@aido/api/vocabulary';
import { FONT_SCALES } from '@src/shared/preferences/font-scale.preference';
import { LANGUAGE_MODES } from '@src/shared/preferences/language.preference';
import { THEME_MODES } from '@src/shared/preferences/theme-mode.preference';
import { z } from 'zod';

const toggleValueSchema = z.enum(['true', 'false']);

// GA는 시각도 문자열로 받는다. 허용 범위는 저장 요청과 같고 소수·앞자리 0은 보내지 않는다.
function createTimeValueSchema(range: z.ZodNumber) {
  return z.templateLiteral([z.int()]).refine((value) => {
    const parsed = range.safeParse(Number(value));
    return parsed.success && String(parsed.data) === value;
  });
}

const preference = updatePreferenceSchema.shape;

export const settingsChangedSchema = z.discriminatedUnion('setting', [
  z.strictObject({
    setting: z.enum([
      'pushEnabled',
      'nightPushEnabled',
      'aiPushEnabled',
      'weatherMorningEnabled',
      'weatherEveningEnabled',
      'weatherEnabled',
    ]),
    value: toggleValueSchema,
  }),
  z.strictObject({
    setting: z.literal('morningReminderHour'),
    value: createTimeValueSchema(preference.morningReminderHour.unwrap()),
  }),
  z.strictObject({
    setting: z.literal('eveningReminderHour'),
    value: createTimeValueSchema(preference.eveningReminderHour.unwrap()),
  }),
  z.strictObject({
    setting: z.enum(['weatherMorningHour', 'weatherEveningHour']),
    value: createTimeValueSchema(preference.weatherMorningHour.unwrap()),
  }),
  z.strictObject({
    setting: z.enum([
      'morningReminderMinute',
      'eveningReminderMinute',
      'weatherMorningMinute',
      'weatherEveningMinute',
    ]),
    value: createTimeValueSchema(preference.morningReminderMinute.unwrap()),
  }),
  z.strictObject({ setting: z.literal('timeFormat'), value: z.enum(TIME_FORMATS) }),
  z.strictObject({ setting: z.literal('theme'), value: z.enum(THEME_MODES) }),
  z.strictObject({ setting: z.literal('language'), value: z.enum(LANGUAGE_MODES) }),
  z.strictObject({ setting: z.literal('font_scale'), value: z.enum(FONT_SCALES) }),
  z.strictObject({ setting: z.literal('app_icon'), value: z.enum(PROFILE_ICON_KEYS) }),
  z.strictObject({
    setting: z.literal('voice_storage'),
    value: z.enum(['remove_all', 'remove_one']),
  }),
]);
