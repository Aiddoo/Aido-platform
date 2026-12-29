import { voiceNoteEntrySchema } from '@src/shared/analytics/schemas/voice-analytics-payload.schema';
import { z } from 'zod';

import { voiceNoteDraftIdSchema } from '../domains/voice-note.model';

export const voiceNoteTabSchema = z.enum(['summary', 'todos', 'transcript']).catch('summary');

export type VoiceNoteTab = z.output<typeof voiceNoteTabSchema>;

export const voiceNoteParamsSchema = z.object({
  draftId: voiceNoteDraftIdSchema,
  /** 정리가 끝났다는 알림으로 열었다. 결과를 바로 한 번 물어 가져온다 */
  isDigestReady: z.stringbool().catch(false),
});

export const voiceNoteRecordParamsSchema = z.object({
  draftId: voiceNoteDraftIdSchema.optional().catch(undefined),
  // oxlint-disable-next-line aido/route-param-name -- 이미 나간 주소다
  entry: voiceNoteEntrySchema.catch('quick_voice_upgrade'),
});
