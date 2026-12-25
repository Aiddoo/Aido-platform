import { toInstant } from '@src/shared/date/instant';

import {
  createPlanApplyRequest,
  createPlannedTodo,
  createSpokenDraft,
  createVoicePlan,
} from '../__tests__/voice.fixtures';
import { createPlanReviewDraft } from './plan-review-draft.model';
import { QuickVoiceDraftPolicy } from './quick-voice-draft.model';

const SPOKEN_AT = '2026-11-05T03:00:00.000Z';
const REQUEST = { idempotencyKey: 'key-1', fingerprint: '내일 장보기' };

describe('QuickVoiceDraftPolicy', () => {
  describe('getRecovery', () => {
    it.each([
      { scenario: '말한 지 23시간 59분이면', now: '2026-11-06T02:59:00.000Z', expected: 'offer' },
      {
        scenario: '말한 지 24시간에서 1밀리초 모자라면',
        now: '2026-11-06T02:59:59.999Z',
        expected: 'offer',
      },
      {
        scenario: '말한 지 정확히 24시간이면',
        now: '2026-11-06T03:00:00.000Z',
        expected: 'discard',
      },
      {
        scenario: '시계를 되돌려 지금이 말한 때보다 이르면',
        now: '2026-11-05T02:00:00.000Z',
        expected: 'offer',
      },
    ])('$scenario $expected다', ({ now, expected }) => {
      // Given
      const draft = createSpokenDraft({ spokenAt: toInstant(SPOKEN_AT) });

      // When
      const recovery = QuickVoiceDraftPolicy.getRecovery(draft, toInstant(now));

      // Then
      expect(recovery).toBe(expected);
    });

    it.each([
      { scenario: '듣다가 꺼졌으면', overrides: { stage: 'heard' }, expected: 'offer' },
      {
        scenario: '나누다가 꺼졌으면 횟수가 줄 수 있어 스스로 보내지 않고',
        overrides: { stage: 'splitting', planRequest: REQUEST },
        expected: 'offer',
      },
      {
        scenario: '고르다가 꺼졌으면',
        overrides: { stage: 'review', isCharged: true },
        expected: 'offer',
      },
      {
        scenario: '저장을 보내고 답을 모르면',
        overrides: { stage: 'adding', applyRequest: createPlanApplyRequest({ status: 'sent' }) },
        expected: 'resend-add',
      },
      {
        scenario: '서버가 저장을 거절했으면 다시 보내지 않고',
        overrides: { stage: 'adding', applyRequest: createPlanApplyRequest({ status: 'failed' }) },
        expected: 'offer',
      },
      { scenario: '이미 할 일이 됐으면', overrides: { stage: 'added' }, expected: 'discard' },
    ] as const)('$scenario $expected다', ({ overrides, expected }) => {
      // Given
      const draft = createSpokenDraft({ spokenAt: toInstant(SPOKEN_AT), ...overrides });

      // When
      const recovery = QuickVoiceDraftPolicy.getRecovery(
        draft,
        toInstant('2026-11-05T03:10:00.000Z'),
      );

      // Then
      expect(recovery).toBe(expected);
    });
  });

  describe('withText', () => {
    const requested = createSpokenDraft({
      text: '내일 장보기',
      stage: 'splitting',
      planRequest: REQUEST,
    });

    it('같은 말이면 보낸 키를 지켜 다시 나눠도 한 번만 차감된다', () => {
      // When
      const next = QuickVoiceDraftPolicy.withText(requested, '내일 장보기');

      // Then
      expect(next).toBe(requested);
    });

    it('말이 늘었으면 앞 키와 결과를 버리고 말한 때는 그대로 둔다', () => {
      // When
      const next = QuickVoiceDraftPolicy.withText(requested, '내일 장보기 하고 운동');

      // Then
      expect(next).toMatchObject({
        text: '내일 장보기 하고 운동',
        spokenAt: requested.spokenAt,
        stage: 'heard',
        planRequest: null,
        plan: null,
      });
    });
  });

  describe('withPlan', () => {
    const splitting = createSpokenDraft({ stage: 'splitting', planRequest: REQUEST });

    it('나눈 결과를 받으면 차감했는지와 함께 남기고 다 쓴 키는 버린다', () => {
      // Given
      const plan = createVoicePlan(createPlannedTodo());

      // When
      const next = QuickVoiceDraftPolicy.withPlan(splitting, { plan, isCharged: true });

      // Then
      expect(next).toMatchObject({
        stage: 'review',
        isCharged: true,
        planRequest: null,
        plan: createPlanReviewDraft(plan),
      });
    });

    it('할 일을 하나도 찾지 못했으면 고를 것이 없어 말만 남긴다', () => {
      // When
      const next = QuickVoiceDraftPolicy.withPlan(splitting, {
        plan: createVoicePlan(),
        isCharged: false,
      });

      // Then
      expect(next).toMatchObject({ stage: 'heard', plan: null, planRequest: null });
      expect(next.text).toBe(splitting.text);
    });
  });

  describe('toCaptureState', () => {
    it('나눈 결과가 있으면 차감 여부까지 고르는 단계로 연다', () => {
      // Given
      const plan = createVoicePlan(createPlannedTodo({ title: '운동' }));
      const draft = createSpokenDraft({
        stage: 'review',
        isCharged: true,
        plan: createPlanReviewDraft(plan),
      });

      // When
      const state = QuickVoiceDraftPolicy.toCaptureState(draft);

      // Then
      expect(state).toMatchObject({
        status: 'review',
        isCharged: true,
        plan: { source: 'quick-voice', actions: plan.actions },
      });
    });

    it('나눈 결과가 없으면 들은 말을 든 채 다시 나눌 수 있는 실패로 연다', () => {
      // Given
      const draft = createSpokenDraft({ text: '내일 장보기', stage: 'splitting' });

      // When
      const state = QuickVoiceDraftPolicy.toCaptureState(draft);

      // Then
      expect(state).toMatchObject({
        status: 'failed',
        reason: 'planning-failed',
        transcript: { sentences: ['내일 장보기'], interim: '' },
      });
    });
  });
});
