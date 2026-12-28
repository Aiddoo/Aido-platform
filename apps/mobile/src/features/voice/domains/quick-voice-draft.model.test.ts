import { TODO_LIMITS } from '@aido/api/vocabulary';
import { createEntitlementSnapshot } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { toInstant } from '@src/shared/date/instant';

import {
  createPlanApplyRequest,
  createPlannedTodo,
  createSpokenDraft,
  createTodoPlan,
} from '../__tests__/voice.fixtures';
import { createPlanReviewDraft } from './plan-review-draft.model';
import { QuickVoiceDraftPolicy } from './quick-voice-draft.model';

const SPOKEN_AT = '2026-11-05T03:00:00.000Z';
const REQUEST = { idempotencyKey: 'key-1', fingerprint: '내일 장보기' };

describe('QuickVoiceDraftPolicy', () => {
  describe('isWithinTodoTitleLimit', () => {
    const longestTitle = '가'.repeat(TODO_LIMITS.TITLE_MAX_LENGTH);

    it.each([
      { description: '최대 길이까지는 한 번에 적는다', text: longestTitle, expected: true },
      {
        description: '입력 양끝의 빈칸은 제목 길이에서 뺀다',
        text: ' ' + longestTitle + ' ',
        expected: true,
      },
      { description: '한 글자라도 넘으면 나눠야 한다', text: longestTitle + '나', expected: false },
    ])('$description', ({ text, expected }) => {
      // Given
      const draft = createSpokenDraft({ text });

      // When
      const fits = QuickVoiceDraftPolicy.isWithinTodoTitleLimit(draft);

      // Then
      expect(fits).toBe(expected);
    });
  });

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
      const plan = createTodoPlan(createPlannedTodo());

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
        plan: createTodoPlan(),
        isCharged: false,
      });

      // Then
      expect(next).toMatchObject({ stage: 'heard', plan: null, planRequest: null });
      expect(next.text).toBe(splitting.text);
    });
  });

  describe('withApplyRequest', () => {
    const review = {
      plan: createPlanReviewDraft(createTodoPlan(createPlannedTodo())),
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
    const ready = { entitlements: free, aiConsent: 'agreed', isFresh: true, now: NOW } as const;

    it.each([
      { length: 1_000, expected: 'split' },
      { length: 1_001, expected: 'suggest-voice-note' },
    ] as const)('들은 말이 $length자면 $expected다', ({ length, expected }) => {
      // Given
      const draft = createSpokenDraft({ text: '가'.repeat(length) });

      // When
      const step = QuickVoiceDraftPolicy.getNextStep(draft, ready);

      // Then
      expect(step).toBe(expected);
    });

    it.each([
      { scenario: '횟수가 남은 무료면', overrides: {}, expected: 'split' },
      { scenario: '프리미엄이면', overrides: { entitlements: premium }, expected: 'split' },
      {
        scenario: '구독 정보를 모르면 서버가 가리게',
        overrides: { entitlements: null },
        expected: 'split',
      },
      {
        scenario: '횟수를 다 썼으면',
        overrides: { entitlements: usedUp },
        expected: 'quota-used-up',
      },
      {
        scenario: '다 썼다는 정보가 오래됐으면 서버가 가리게',
        overrides: { entitlements: usedUp, isFresh: false },
        expected: 'split',
      },
      {
        scenario: '동의한 적이 없으면',
        overrides: { aiConsent: 'missing' },
        expected: 'ask-consent',
      },
      {
        scenario: '동의를 미뤘으면 다시 묻지 않고',
        overrides: { aiConsent: 'put-off' },
        expected: 'consent-put-off',
      },
      {
        scenario: '횟수를 다 썼으면 동의를 묻지 않고',
        overrides: { entitlements: usedUp, aiConsent: 'missing' },
        expected: 'quota-used-up',
      },
    ] as const)('$scenario $expected다', ({ overrides, expected }) => {
      // Given
      const draft = createSpokenDraft({ text: '밥 먹기' });

      // When
      const step = QuickVoiceDraftPolicy.getNextStep(draft, { ...ready, ...overrides });

      // Then
      expect(step).toBe(expected);
    });

    it('횟수를 다 썼어도 앞서 보낸 말은 같은 키로 결과를 받는다', () => {
      // Given
      const draft = createSpokenDraft({ stage: 'splitting', planRequest: REQUEST });

      // When
      const step = QuickVoiceDraftPolicy.getNextStep(draft, { ...ready, entitlements: usedUp });

      // Then
      expect(step).toBe('split');
    });
  });

  describe('getStepWithoutAi', () => {
    const timeZone = 'Asia/Seoul';
    const failed = { cause: 'failed', isFreeOfCharge: true, canRetry: true } as const;

    it.each([
      { cause: 'quota-used-up' },
      { cause: 'consent-put-off' },
      { cause: 'offline' },
      failed,
    ] as const)('하나로 읽히는 말은 $cause여도 묻지 않고 휴대폰이 적는다', (miss) => {
      // Given
      const draft = createSpokenDraft({ text: '내일 오후 3시 치과' });

      // When
      const step = QuickVoiceDraftPolicy.getStepWithoutAi(draft, { miss, timeZone });

      // Then
      expect(step).toMatchObject({
        type: 'add',
        todo: { title: '치과', startDate: '2026-11-06', scheduledTime: '15:00', categoryId: null },
      });
    });

    it.each([
      { text: '빨래하고 청소하기', kind: 'multiple' },
      { text: '이번 주말에 등산', kind: 'unreadable-date' },
      { text: '가'.repeat(201), kind: 'single' },
    ] as const)('휴대폰이 하나로 적을 수 없는 말($kind)은 사람이 고른다', ({ text, kind }) => {
      // Given
      const draft = createSpokenDraft({ text });

      // When
      const step = QuickVoiceDraftPolicy.getStepWithoutAi(draft, { miss: failed, timeZone });

      // Then
      expect(step).toEqual({ type: 'ask', kind });
    });

    it('AI가 할 일이 없다고 본 말은 하나로 읽혀도 말없이 적지 않는다', () => {
      // Given
      const draft = createSpokenDraft({ text: '안녕' });

      // When
      const step = QuickVoiceDraftPolicy.getStepWithoutAi(draft, {
        miss: { cause: 'nothing-found', isFreeOfCharge: true },
        timeZone,
      });

      // Then
      expect(step).toEqual({ type: 'ask', kind: 'single' });
    });
  });
});
