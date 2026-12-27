import { createDateKey } from '@src/testing/date-key';

import { createSpokenVoiceNote, createVoiceNoteDigest } from '../__tests__/voice-note.fixtures';
import { createPlannedMemo, createPlannedTodo, createTodoPlan } from '../__tests__/voice.fixtures';
import { createPlanReviewDraft } from '../domains/plan-review-draft.model';
import { VoiceNotePolicy } from '../domains/voice-note.model';
import { voiceNoteDraftSchema } from './voice-note-draft.schema';

describe('voiceNoteDraftSchema', () => {
  it('저장한 순간은 ISO 문자열로 남고 읽으면 Date로 돌아온다', () => {
    // Given
    const note = createSpokenVoiceNote({ digest: createVoiceNoteDigest() });

    // When
    const stored = voiceNoteDraftSchema.encode(note);
    const restored = voiceNoteDraftSchema.decode(JSON.parse(JSON.stringify(stored)));

    // Then
    expect(stored.createdAt).toBe('2026-11-01T00:00:00.000Z');
    expect(restored).toEqual(note);
  });

  it('고친 카드까지 저장했다가 달력 날짜를 그대로 되살린다', () => {
    // Given
    const plan = createTodoPlan(createPlannedTodo({ startDate: createDateKey('2026-11-06') }));
    const note = createSpokenVoiceNote({ planDraft: createPlanReviewDraft(plan) });

    // When
    const stored = JSON.parse(JSON.stringify(voiceNoteDraftSchema.encode(note)));
    const restored = voiceNoteDraftSchema.decode(stored);

    // Then
    const [action] = restored.planDraft?.form.actions ?? [];
    expect(action?.type === 'create-todo' && action.startDate).toBe('2026-11-06');
  });

  it('검토 초안이 깨졌으면 글자는 살리고 그 칸만 비운다', () => {
    // Given
    const note = createSpokenVoiceNote();
    const stored = JSON.parse(JSON.stringify(voiceNoteDraftSchema.encode(note)));

    // When
    const restored = voiceNoteDraftSchema.decode({ ...stored, planDraft: { form: 'broken' } });

    // Then
    expect(restored.planDraft).toBeNull();
    expect(restored.sentences).toHaveLength(1);
  });

  it('저장된 초안에 제목이 빈 카드가 있어도 나머지 카드를 살리고 못 살린 수를 남긴다', () => {
    // Given
    const plan = {
      ...createTodoPlan(
        createPlannedTodo({ actionId: 'todo-1', title: '운동' }),
        createPlannedTodo({ actionId: 'todo-2', title: '장보기' }),
      ),
      omittedTodoCount: 1,
    };
    const note = VoiceNotePolicy.withPlanDraft(
      createSpokenVoiceNote(),
      createPlanReviewDraft(plan),
    );
    const stored = JSON.parse(JSON.stringify(voiceNoteDraftSchema.encode(note)));
    stored.planDraft.form.actions[0].title = '';

    // When
    const restored = voiceNoteDraftSchema.decode(stored);

    // Then
    expect(restored.planDraft?.form.actions.map(({ title }) => title)).toEqual(['장보기']);
    expect(restored.planDraft?.omittedTodoCount).toBe(2);
    expect(VoiceNotePolicy.hasEmptyPlan(restored)).toBe(false);
  });

  it('1.19.0에서 저장한 메모 카드도 그대로 읽는다', () => {
    // Given
    const memo = { ...createPlannedMemo(), isSelected: true };
    const stored = {
      ...JSON.parse(JSON.stringify(voiceNoteDraftSchema.encode(createSpokenVoiceNote()))),
      planDraft: { omittedTodoCount: 0, form: { actions: [memo] } },
    };

    // When
    const restored = voiceNoteDraftSchema.decode(stored);

    // Then
    expect(restored.planDraft?.form.actions).toEqual([memo]);
  });
});
