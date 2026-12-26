import { z } from 'zod';

import { voiceNoteDraftIdSchema } from '../domains/voice-note.model';

export const voiceNoteTabSchema = z.enum(['summary', 'todos', 'transcript']).catch('summary');

export type VoiceNoteTab = z.output<typeof voiceNoteTabSchema>;

export const voiceNoteParamsSchema = z.object({
  draftId: voiceNoteDraftIdSchema,
});

export const voiceNoteRecordParamsSchema = z.object({
  draftId: voiceNoteDraftIdSchema.optional().catch(undefined),
  // oxlint-disable-next-line aido/route-param-name -- 이미 나간 주소다
  entry: z.enum(['feed_voice_button', 'quick_voice_upgrade']).catch('quick_voice_upgrade'),
});
