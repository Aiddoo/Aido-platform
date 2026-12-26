import {
  recurringSuggestionSchema,
  suggestionActionResponseSchema,
  suggestionListResponseSchema,
} from '@aido/api/contracts/ai/v1';
import { z } from 'zod';

/** 계약은 선택 칸이지만 지금 서버는 근거(없으면 null)와 분석 상태를 항상 보낸다 */
export const suggestionSchema = recurringSuggestionSchema.required({ evidence: true });
export type SuggestionResponse = z.output<typeof suggestionSchema>;

export const suggestionListEnvelopeSchema = suggestionListResponseSchema
  .extend({ suggestions: z.array(suggestionSchema) })
  .required({ analysis: true });
export type SuggestionListEnvelope = z.output<typeof suggestionListEnvelopeSchema>;

export const suggestionActionEnvelopeSchema = suggestionActionResponseSchema.extend({
  suggestion: suggestionSchema,
});
