import { ACTION_PLAN_LIMITS } from '@aido/api/vocabulary';
import { range } from 'es-toolkit';

import { createSpokenVoiceNote, createVoiceNoteSentence } from '../__tests__/voice-note.fixtures';
import { createPlannedTodo } from '../__tests__/voice.fixtures';
import { toApplyActionPlanRequest, toVoiceNoteDigestInput, toVoicePlan } from './voice-plan.mapper';

const todoDto = {
  type: 'CREATE_TODO',
  key: 't1',
  title: '헬스',
  startDate: '2026-11-05',
  endDate: null,
  scheduledTime: '19:00',
  repeat: {
    frequency: 'WEEKLY',
    interval: 1,
    weekdays: ['MON', 'WED'],
    end: { type: 'UNTIL', date: '2026-12-31' },
  },
  visibility: null,
  priority: 'NONE',
  reminderMinutes: null,
  items: [{ title: '스트레칭' }],
  categoryId: null,
  duplicateOfTodoId: 3,
};

describe('toVoicePlan', () => {
  it('모르는 행동 타입은 버리고 아는 행동만 남긴다', () => {
    // Given
    const actions = [todoDto, { type: 'SEND_EMAIL', key: 'x' }];

    // When
    const plan = toVoicePlan('plan-1', 'quick-voice', { actions, omittedTodoCount: 2 });

    // Then
    expect(plan.actions).toHaveLength(1);
    expect(plan.omittedTodoCount).toBe(2);
  });

  it('달력 날짜는 그대로 옮기고, 반복은 앱 모델로 바꾼다', () => {
    // When
    const plan = toVoicePlan('plan-1', 'quick-voice', { actions: [todoDto], omittedTodoCount: 0 });

    // Then
    expect(plan.actions[0]).toMatchObject({
      startDate: '2026-11-05',
      repeat: {
        frequency: 'WEEKLY',
        weekdays: ['MON', 'WED'],
        end: { type: 'UNTIL', date: '2026-12-31' },
      },
    });
  });
});

describe('모르는 우선순위와 알림', () => {
  it('값 하나를 몰라도 계획을 버리지 않고 기본값으로 읽는다', () => {
    // Given
    const actions = [
      { ...todoDto, key: 't1', priority: 'URGENT', reminderMinutes: [100_000] },
      { ...todoDto, key: 't2', priority: 'HIGH', reminderMinutes: [10] },
    ];

    // When
    const plan = toVoicePlan('plan-1', 'quick-voice', { actions, omittedTodoCount: 0 });

    // Then
    expect(plan.actions).toMatchObject([
      { actionId: 't1', priority: 'NONE', reminderMinutes: null },
      { actionId: 't2', priority: 'HIGH', reminderMinutes: [10] },
    ]);
  });
});

describe('toApplyActionPlanRequest', () => {
  it.each([
    {
      scenario: '고르지 않은 우선순위와 알림은 보내지 않아 1.19.0의 요청과 같다',
      overrides: {},
      expected: {},
    },
    {
      scenario: '고른 우선순위와 끈 알림은 보낸다',
      overrides: { priority: 'LOW' as const, reminderMinutes: [] },
      expected: { priority: 'LOW', reminderMinutes: [] },
    },
  ])('$scenario', ({ overrides, expected }) => {
    // Given
    const todo = createPlannedTodo(overrides);

    // When
    const request = toApplyActionPlanRequest({
      source: 'quick-voice',
      actions: [todo],
      fallbackCategoryId: 7,
    });

    // Then
    expect(JSON.parse(JSON.stringify(request))).toEqual({
      source: 'QUICK_VOICE',
      actions: [
        {
          type: 'CREATE_TODO',
          key: 'a1',
          title: '영양제 먹기',
          startDate: '2026-11-05',
          endDate: null,
          scheduledTime: '08:00',
          repeat: null,
          visibility: null,
          items: [],
          categoryId: 1,
          ...expected,
        },
      ],
    });
  });

  it('카테고리를 고르지 못한 할 일은 시트의 현재 카테고리로 채운다', () => {
    // Given
    const todo = createPlannedTodo({ categoryId: null });

    // When
    const request = toApplyActionPlanRequest({
      source: 'quick-text',
      actions: [todo],
      fallbackCategoryId: 7,
    });

    // Then
    expect(request).toMatchObject({
      source: 'QUICK_TEXT',
      actions: [{ type: 'CREATE_TODO', categoryId: 7, startDate: '2026-11-05' }],
    });
  });
});

describe('toVoiceNoteDigestInput', () => {
  it('문장을 글자와 시각 구간으로 만들고 말한 때와 끝나면 열 녹음을 함께 보낸다', () => {
    // Given
    const note = createSpokenVoiceNote({
      durationMs: 178_400,
      sentences: [
        createVoiceNoteSentence({ text: '첫 문장.', startMs: 0, endMs: 2_000 }),
        createVoiceNoteSentence({ text: '   ', startMs: 2_000, endMs: 3_000 }),
        createVoiceNoteSentence({
          text: '둘째 문장.',
          startMs: 3_000,
          endMs: 5_000,
          isBookmarked: true,
        }),
      ],
    });

    // When
    const input = toVoiceNoteDigestInput(note);

    // Then
    expect(input).toEqual({
      text: '첫 문장. 둘째 문장.',
      durationSeconds: 178,
      spokenAt: '2026-11-01T00:00:00.000Z',
      notifyWhenDone: { noteId: 'draft-1' },
      segments: [
        { startMs: 0, text: '첫 문장.', isBookmarked: false },
        { startMs: 3_000, text: '둘째 문장.', isBookmarked: true },
      ],
    });
  });

  it('문장이 서버 상한을 넘으면 이웃끼리 묶어 상한 안에 넣고 깃발은 남긴다', () => {
    // Given
    const sentences = range(1_000).map((index) =>
      createVoiceNoteSentence({
        text: `문장 ${index}`,
        startMs: index * 1_000,
        endMs: index * 1_000 + 1_000,
        isBookmarked: index === 1,
      }),
    );
    const note = createSpokenVoiceNote({ sentences });

    // When
    const { segments } = toVoiceNoteDigestInput(note);

    // Then
    expect(segments.length).toBeLessThanOrEqual(ACTION_PLAN_LIMITS.DIGEST_MAX_SEGMENTS);
    expect(segments[0]).toEqual({ startMs: 0, text: '문장 0 문장 1', isBookmarked: true });
  });
});
