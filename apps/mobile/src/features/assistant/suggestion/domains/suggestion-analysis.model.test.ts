import { AI_SUGGESTION_ANALYSIS_STATES } from '@aido/api/vocabulary';
import { toInstant } from '@src/shared/date/instant';

import { SuggestionAnalysisPolicy } from './suggestion-analysis.model';

describe('SuggestionAnalysisPolicy', () => {
  it('분석이 도는 동안에만 결과를 기다린다', () => {
    // When
    const waitingStates = [...AI_SUGGESTION_ANALYSIS_STATES, 'UNKNOWN' as const].filter((state) =>
      SuggestionAnalysisPolicy.shouldWaitForResult({
        state,
        canRequestNow: false,
        nextAnalysisAt: toInstant('2026-11-16T15:00:00.000Z'),
      }),
    );

    // Then
    expect(waitingStates).toEqual(['ANALYZING']);
  });
});
