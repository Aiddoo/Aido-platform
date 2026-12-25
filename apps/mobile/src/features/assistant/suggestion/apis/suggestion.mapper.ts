import type { SuggestionAnalysis as SuggestionAnalysisDto } from '@aido/api/contracts/ai/v1';
import { toInstant } from '@src/shared/date/instant';
import { pick } from 'es-toolkit';

import type { AiSuggestionList } from '../domains/ai-suggestion-list.model';
import type { AiSuggestion } from '../domains/ai-suggestion.model';
import type { SuggestionAnalysis } from '../domains/suggestion-analysis.model';
import type {
  SuggestionListEnvelope,
  SuggestionResponse,
} from '../schemas/suggestion-response.schema';

export function toAiSuggestion(dto: SuggestionResponse): AiSuggestion {
  return pick(dto, [
    'id',
    'title',
    'daysOfWeek',
    'scheduledTime',
    'suggestedCategoryId',
    'evidence',
  ]);
}

export function toSuggestionAnalysis(dto: SuggestionAnalysisDto): SuggestionAnalysis {
  return {
    ...pick(dto, ['state', 'canRequestNow']),
    nextAnalysisAt: toInstant(dto.nextAnalysisAt),
  };
}

export function toAiSuggestionList(dto: SuggestionListEnvelope): AiSuggestionList {
  return {
    suggestions: dto.suggestions.map(toAiSuggestion),
    analysis: toSuggestionAnalysis(dto.analysis),
  };
}
