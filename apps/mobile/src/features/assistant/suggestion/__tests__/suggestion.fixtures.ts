import { suggestionAnalysisSchema as suggestionAnalysisDtoSchema } from '@aido/api/contracts/ai/v1';
import { defineFixture } from '@src/testing/fixture';

import { type AiSuggestion, aiSuggestionSchema } from '../domains/ai-suggestion.model';
import { suggestionAnalysisSchema } from '../domains/suggestion-analysis.model';
import {
  suggestionListEnvelopeSchema,
  suggestionSchema,
} from '../schemas/suggestion-response.schema';

const SUGGESTION = {
  id: 1,
  title: '아침 스트레칭',
  daysOfWeek: ['MON', 'WED'],
  scheduledTime: '07:30',
  suggestedCategoryId: null,
  evidence: { recordedCount: 9, completedCount: 8, periodDays: 14 },
} satisfies AiSuggestion;

export const createAiSuggestion = defineFixture(aiSuggestionSchema, SUGGESTION);

export const createSuggestionDto = defineFixture(suggestionSchema, {
  ...SUGGESTION,
  confidence: 0.82,
  reason: '최근 3주 동안 월·수 아침에 스트레칭을 했어요',
  status: 'PENDING',
  expiresAt: '2026-11-20T00:00:00.000Z',
  createdAt: '2026-11-12T00:00:00.000Z',
});

const ANALYSIS = {
  state: 'WAITING_FOR_NEXT_RUN',
  canRequestNow: true,
  nextAnalysisAt: '2026-11-17T07:00:00.000Z',
} as const;

export const createSuggestionAnalysis = defineFixture(suggestionAnalysisSchema, ANALYSIS);

export const createSuggestionAnalysisDto = defineFixture(suggestionAnalysisDtoSchema, ANALYSIS);

export const createSuggestionListDto = defineFixture(suggestionListEnvelopeSchema, {
  suggestions: [createSuggestionDto()],
  analysis: createSuggestionAnalysisDto({ state: 'HAS_SUGGESTIONS', canRequestNow: false }),
});
