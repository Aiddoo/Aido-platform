import { createPlannedTodo, createVoicePlan } from '../__tests__/voice.fixtures';
import { createPlanReviewDraft } from '../domains/plan-review-draft.model';
import type { PlannedTodo } from '../domains/planned-action.model';
import type { QuickVoiceState } from '../domains/quick-voice.model';
import { findQuickVoiceNote } from './quick-voice-note.view-model';

const TEXT = '치과 가고 장보기';
const DENTIST = createPlannedTodo({ actionId: 'a1', title: '치과' });
const GROCERY = createPlannedTodo({ actionId: 'a2', title: '장보기' });

function createAddingState(...found: PlannedTodo[]): QuickVoiceState {
  return {
    status: 'adding',
    text: TEXT,
    adding: {
      origin: 'plan',
      actions: found,
      review: { plan: createPlanReviewDraft(createVoicePlan(...found)), isCharged: true },
    },
  };
}

describe('findQuickVoiceNote', () => {
  it('고르던 할 일이 여럿이면 저장이 끝날 때까지 쪽지를 열어 둔다', () => {
    // Given
    const state = createAddingState(DENTIST, GROCERY);

    // When
    const note = findQuickVoiceNote(state);

    // Then
    expect(note).toBe(state);
  });

  it.each<{ scenario: string; state: QuickVoiceState }>([
    { scenario: '찾은 할 일이 하나라 고르지 않고 저장하는 중', state: createAddingState(DENTIST) },
    {
      scenario: 'AI 없이 하나를 저장하는 중',
      state: {
        status: 'adding',
        text: TEXT,
        adding: { origin: 'spoken', actions: [DENTIST], review: null },
      },
    },
    {
      scenario: '나누는 중',
      state: { status: 'splitting', text: TEXT, reason: 'several-todos' },
    },
  ])('$scenario이면 쪽지 없이 말풍선이 알린다', ({ state }) => {
    // When
    const note = findQuickVoiceNote(state);

    // Then
    expect(note).toBeNull();
  });
});
