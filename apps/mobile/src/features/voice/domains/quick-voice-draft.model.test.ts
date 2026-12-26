import { createEntitlementSnapshot } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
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

  describe('withApplyRequest', () => {
    const review = {
      plan: createPlanReviewDraft(createVoicePlan(createPlannedTodo())),
      isCharged: true,
    };

    it.each([
      { scenario: '나눈 결과가 있으면 고르던 자리로', overrides: review, expected: 'review' },
      { scenario: '한 줄로 적던 말이면 들은 자리로', overrides: {}, expected: 'heard' },
    ])('보낸 저장을 거두면 $scenario 돌아간다', ({ overrides, expected }) => {
      // Given
      const adding = createSpokenDraft({
        ...overrides,
        stage: 'adding',
        applyRequest: createPlanApplyRequest(),
      });

      // When
      const next = QuickVoiceDraftPolicy.withApplyRequest(adding, null);

      // Then
      expect(next).toMatchObject({ ...overrides, stage: expected, applyRequest: null });
    });
  });

  describe('getNextStep', () => {
    const NOW = toInstant('2026-11-05T03:00:10.000Z');
    const free = createEntitlementSnapshot();
    const usedUp = createEntitlementSnapshot({ used: { AI_PARSE: 10 } });
    const premium = createEntitlementSnapshot({ tier: 'PREMIUM' });
    const several = { kind: 'multiple', hasAiConsent: true, isFresh: true } as const;

    it.each([
      { length: 200, expected: 'add' },
      { length: 201, expected: 'compose' },
    ] as const)('할 일 하나로 들렸고 $length자면 $expected다', ({ length, expected }) => {
      // Given
      const draft = createSpokenDraft({ text: '가'.repeat(length) });

      // When
      const step = QuickVoiceDraftPolicy.getNextStep(draft, {
        kind: 'single',
        entitlements: null,
        isFresh: false,
        hasAiConsent: false,
        now: NOW,
      });

      // Then
      expect(step).toBe(expected);
    });

    it.each([
      { length: 1_000, expected: 'ask' },
      { length: 1_001, expected: 'suggest-voice-note' },
    ] as const)('여러 개로 들렸고 $length자면 $expected다', ({ length, expected }) => {
      // Given
      const draft = createSpokenDraft({ text: '가'.repeat(length) });

      // When
      const step = QuickVoiceDraftPolicy.getNextStep(draft, {
        ...several,
        entitlements: free,
        now: NOW,
      });

      // Then
      expect(step).toBe(expected);
    });

    it.each([
      { scenario: '구독 정보를 모르면', overrides: { entitlements: null }, expected: 'ask' },
      { scenario: '횟수가 남은 무료면', overrides: { entitlements: free }, expected: 'ask' },
      {
        scenario: '날짜를 읽지 못한 말도',
        overrides: { entitlements: free, kind: 'unreadable-date' },
        expected: 'ask',
      },
      {
        scenario: '횟수를 다 썼으면',
        overrides: { entitlements: usedUp },
        expected: 'quota-used-up',
      },
      {
        scenario: '구독을 방금 확인했으면 묻지 않고',
        overrides: { entitlements: premium },
        expected: 'split',
      },
      {
        scenario: '구독을 방금 확인했지만 동의가 없으면',
        overrides: { entitlements: premium, hasAiConsent: false },
        expected: 'ask-consent',
      },
      {
        scenario: '예전에 받은 구독 정보뿐이면 말없이 차감하지 않게',
        overrides: { entitlements: premium, isFresh: false },
        expected: 'ask',
      },
    ] as const)('여러 개로 들렸을 때 $scenario $expected다', ({ overrides, expected }) => {
      // Given
      const draft = createSpokenDraft({ text: '치과 가고 장보기' });

      // When
      const step = QuickVoiceDraftPolicy.getNextStep(draft, {
        ...several,
        ...overrides,
        now: NOW,
      });

      // Then
      expect(step).toBe(expected);
    });
  });
});
