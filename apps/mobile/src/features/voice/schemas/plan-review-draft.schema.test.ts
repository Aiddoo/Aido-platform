import { RELEASED_VOICE_NOTE_DRAFTS } from '../__tests__/voice-note.fixtures';
import {
  savedVoiceNotePlanDraftSchema,
  storedPlanReviewDraftSchema,
} from './plan-review-draft.schema';

const [todo, repeat, memo] = RELEASED_VOICE_NOTE_DRAFTS.pending.planDraft.form.actions;
const restoredTodo = { ...todo, priority: 'NONE', reminderMinutes: null };

describe('storedPlanReviewDraftSchema', () => {
  it('빠른 말하기에서 날짜가 깨진 카드와 메모만 빼고 못 살린 수를 더한다', () => {
    // Given
    const stored = {
      omittedTodoCount: 1,
      form: {
        actions: [todo, { ...todo, actionId: 'bad-date', startDate: 'not-a-date' }, memo, repeat],
      },
    };

    // When
    const draft = storedPlanReviewDraftSchema.parse(stored);

    // Then
    expect(draft.omittedTodoCount).toBe(3);
    expect(draft.form.actions).toEqual([restoredTodo, repeat]);
  });
});

describe('savedVoiceNotePlanDraftSchema', () => {
  it('1.19.0 녹음에서 일부 카드가 깨져도 메모와 할 일의 순서와 선택을 살린다', () => {
    // Given
    const stored = {
      omittedTodoCount: 1,
      form: { actions: [todo, null, repeat, { type: 'create-memo' }, memo] },
    };

    // When
    const draft = savedVoiceNotePlanDraftSchema.parse(stored);

    // Then
    expect(draft.omittedTodoCount).toBe(3);
    expect(draft.form.actions).toEqual([restoredTodo, repeat, memo]);
  });
});
