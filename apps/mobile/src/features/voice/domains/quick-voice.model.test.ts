import { createParentTodo } from '@src/features/planning/todo/__tests__/sub-todo.fixtures';

import { createPlannedTodo, createTodoPlan } from '../__tests__/voice.fixtures';
import { createPlanReviewDraft } from './plan-review-draft.model';
import {
  createQuickVoiceState,
  type ListeningPlace,
  type QuickVoiceEvent,
  QuickVoicePolicy,
  type QuickVoiceState,
} from './quick-voice.model';

const TEXT = '치과 가고 장보기';
const RESTING = createQuickVoiceState();
const NEW_TODO = createPlannedTodo({ actionId: 'a1', title: '치과' });
const OTHER_TODO = createPlannedTodo({ actionId: 'a2', title: '장보기' });
const DUPLICATE_TODO = createPlannedTodo({ actionId: 'a3', duplicateOfTodoId: 7 });
const PLAN = createPlanReviewDraft(createTodoPlan(NEW_TODO, OTHER_TODO));
const ACTIONS = [NEW_TODO, OTHER_TODO];
const REVIEW = { plan: PLAN, isCharged: true };
const ADDING = { origin: 'plan', actions: ACTIONS, review: REVIEW } as const;
const MISS = { cause: 'failed', isFreeOfCharge: true, canRetry: true } as const;
const ADDED = {
  status: 'added',
  text: TEXT,
  origin: 'plan',
  todos: [createParentTodo()],
  isCharged: true,
  undo: 'available',
} as const satisfies QuickVoiceState;

const EVERY_STATE: readonly QuickVoiceState[] = [
  RESTING,
  { status: 'asking-permission' },
  { status: 'opening' },
  { status: 'listening', hasWords: false },
  { status: 'listening', hasWords: true },
  { status: 'closing', reason: 'finished' },
  { status: 'reading', text: TEXT },
  { status: 'asking-consent', text: TEXT, isRenewal: false },
  { status: 'splitting', text: TEXT },
  { status: 'ai-missed', text: TEXT, kind: 'multiple', miss: MISS },
  { status: 'reviewing', text: TEXT, review: REVIEW, hasRepeatLimit: false },
  { status: 'adding', text: TEXT, adding: ADDING },
  { status: 'add-failed', text: TEXT, adding: ADDING, problem: 'refused' },
  ADDED,
  { status: 'reopenable', text: TEXT, cause: 'set-aside' },
  { status: 'limit-reached', limit: 'duration', text: TEXT },
  { status: 'mic-blocked', problem: 'nothing-heard' },
];

function transitionThrough(...events: QuickVoiceEvent[]): QuickVoiceState {
  return events.reduce<QuickVoiceState>(
    (state, event) => QuickVoicePolicy.transition(state, event),
    RESTING,
  );
}

describe('QuickVoicePolicy', () => {
  describe('getAvailableAction', () => {
    it.each([
      [{ status: 'resting' }, 'listen'],
      [{ status: 'reopenable', text: TEXT, cause: 'earlier' }, 'listen'],
      [{ status: 'mic-blocked', problem: 'nothing-heard' }, 'listen'],
      [ADDED, 'listen'],
      [{ ...ADDED, undo: 'failed' }, 'listen'],
      [{ ...ADDED, undo: 'sending' }, null],
      [{ status: 'asking-permission' }, null],
      [{ status: 'opening' }, 'stop'],
      [{ status: 'listening', hasWords: false }, 'stop'],
      [{ status: 'listening', hasWords: true }, 'finish'],
      [{ status: 'closing', reason: 'finished' }, null],
      [{ status: 'reading', text: TEXT }, null],
      [{ status: 'splitting', text: TEXT }, null],
      [{ status: 'adding', text: TEXT, adding: ADDING }, null],
    ] as const satisfies readonly (readonly [QuickVoiceState, string | null])[])(
      '%o일 때 할 수 있는 일은 %s다',
      (state, expected) => {
        // When
        const action = QuickVoicePolicy.getAvailableAction(state);

        // Then
        expect(action).toBe(expected);
      },
    );
  });

  describe('canListen', () => {
    const HERE: ListeningPlace = {
      isMyTodoList: true,
      isFrontmost: true,
      isAppInForeground: true,
    };

    it.each([
      { scenario: '내 할 일 화면이 맨 앞이면', place: HERE, expected: true },
      { scenario: '친구 목록이면', place: { ...HERE, isMyTodoList: false }, expected: false },
      { scenario: '다른 창이 덮었으면', place: { ...HERE, isFrontmost: false }, expected: false },
      {
        scenario: '앱이 뒤에 있으면',
        place: { ...HERE, isAppInForeground: false },
        expected: false,
      },
    ])(
      '$scenario 쉴 때도, 권한을 물은 뒤에도, 마이크를 열기 바로 전에도 $expected다',
      ({ place, expected }) => {
        // Given
        const states: QuickVoiceState[] = [
          RESTING,
          { status: 'asking-permission' },
          { status: 'opening' },
        ];

        // When
        const results = states.map((state) => QuickVoicePolicy.canListen(state, place));

        // Then
        expect(results).toEqual([expected, expected, expected]);
      },
    );

    it('정리하거나 저장하는 동안에는 맨 앞이어도 듣지 않는다', () => {
      // Given
      const busy: QuickVoiceState[] = [
        { status: 'splitting', text: TEXT },
        { status: 'adding', text: TEXT, adding: ADDING },
      ];

      // When
      const results = busy.map((state) => QuickVoicePolicy.canListen(state, HERE));

      // Then
      expect(results).toEqual([false, false]);
    });
  });

  describe('transition', () => {
    it('권한을 확인하고 마이크가 열린 뒤에만 듣는다', () => {
      // When
      const asking = transitionThrough({ type: 'ask-permission' });
      const opening = transitionThrough({ type: 'ask-permission' }, { type: 'open' });
      const listening = transitionThrough(
        { type: 'ask-permission' },
        { type: 'open' },
        { type: 'start' },
      );

      // Then
      expect(asking).toEqual({ status: 'asking-permission' });
      expect(opening).toEqual({ status: 'opening' });
      expect(listening).toEqual({ status: 'listening', hasWords: false });
    });

    it.each([
      {
        reason: 'finished',
        closed: { text: TEXT, problem: null },
        expected: { status: 'reading', text: TEXT },
      },
      {
        reason: 'finished',
        closed: { text: '', problem: null },
        expected: { status: 'mic-blocked', problem: 'nothing-heard' },
      },
      {
        reason: 'stopped',
        closed: { text: TEXT, problem: null },
        expected: { status: 'reopenable', text: TEXT, cause: 'set-aside' },
      },
      { reason: 'stopped', closed: { text: '', problem: null }, expected: RESTING },
      {
        reason: 'left',
        closed: { text: TEXT, problem: null },
        expected: { status: 'reopenable', text: TEXT, cause: 'set-aside' },
      },
      { reason: 'left', closed: { text: '', problem: null }, expected: RESTING },
      {
        reason: 'limit',
        closed: { text: TEXT, problem: null },
        expected: { status: 'limit-reached', limit: 'duration', text: TEXT },
      },
      {
        reason: 'limit',
        closed: { text: '', problem: null },
        expected: { status: 'mic-blocked', problem: 'nothing-heard' },
      },
      {
        reason: 'failed',
        closed: { text: TEXT, problem: 'offline' },
        expected: { status: 'reading', text: TEXT },
      },
      {
        reason: 'failed',
        closed: { text: '', problem: 'offline' },
        expected: { status: 'mic-blocked', problem: 'offline' },
      },
    ] as const)(
      '$reason로 닫혔고 들은 말이 "$closed.text"면 $expected.status다',
      ({ reason, closed, expected }) => {
        // When
        const next = QuickVoicePolicy.transition(
          { status: 'closing', reason },
          { type: 'closed', ...closed },
        );

        // Then
        expect(next).toEqual(expected);
      },
    );

    it.each([
      [{ type: 'exceed-length' }, { status: 'limit-reached', limit: 'length', text: TEXT }],
      [
        { type: 'ask-consent', isRenewal: false },
        { status: 'asking-consent', text: TEXT, isRenewal: false },
      ],
      [{ type: 'split' }, { status: 'splitting', text: TEXT }],
      [
        { type: 'miss-ai', kind: 'multiple', miss: MISS },
        { status: 'ai-missed', text: TEXT, kind: 'multiple', miss: MISS },
      ],
    ] as const satisfies readonly (readonly [QuickVoiceEvent, QuickVoiceState])[])(
      '다 들은 뒤 $0.type이면 들은 말을 든 채 $1.status다',
      (event, expected) => {
        // When
        const next = QuickVoicePolicy.transition({ status: 'reading', text: TEXT }, event);

        // Then
        expect(next).toEqual(expected);
      },
    );

    it.each([
      {
        scenario: '둘 이상 찾으면 고르게 한다',
        plan: PLAN,
        expected: { status: 'reviewing', hasRepeatLimit: false },
      },
      {
        scenario: '하나만 찾으면 묻지 않고 바로 적는다',
        plan: createPlanReviewDraft(createTodoPlan(NEW_TODO)),
        expected: { status: 'adding', adding: { origin: 'plan', actions: [NEW_TODO] } },
      },
      {
        scenario: '이미 있는 하나만 찾으면 또 적지 않고 보여 준다',
        plan: createPlanReviewDraft(createTodoPlan(DUPLICATE_TODO)),
        expected: { status: 'reviewing' },
      },
    ])('AI가 정리한 결과에서 $scenario', ({ plan, expected }) => {
      // When
      const next = QuickVoicePolicy.transition(
        { status: 'splitting', text: TEXT },
        { type: 'planned', review: { plan, isCharged: true } },
      );

      // Then
      expect(next).toMatchObject(expected);
    });

    it('고른 카드를 두 번 추가해도 한 번만 저장하러 간다', () => {
      // Given
      const chosen: QuickVoiceEvent = { type: 'add-chosen', plan: PLAN, actions: [OTHER_TODO] };
      const adding = QuickVoicePolicy.transition(
        { status: 'reviewing', text: TEXT, review: REVIEW, hasRepeatLimit: false },
        chosen,
      );

      // When
      const again = QuickVoicePolicy.transition(adding, chosen);

      // Then
      expect(adding).toMatchObject({ status: 'adding', adding: { actions: [OTHER_TODO] } });
      expect(again).toBe(adding);
    });

    it.each([
      ['not-sent', 'adding'],
      ['unconfirmed', 'adding'],
      ['refused', 'add-failed'],
      ['repeat-limit', 'add-failed'],
    ] as const)('저장이 %s로 실패한 뒤 다시 시도하면 %s다', (problem, expected) => {
      // Given
      const failed: QuickVoiceState = { status: 'add-failed', text: TEXT, adding: ADDING, problem };

      // When
      const next = QuickVoicePolicy.transition(failed, { type: 'retry-add' });

      // Then
      expect(next).toMatchObject({ status: expected, adding: { actions: ACTIONS } });
    });

    it('여럿을 적다 반복 한도에 걸리면 고르던 자리로 돌아가 고치게 한다', () => {
      // When
      const next = QuickVoicePolicy.transition(
        { status: 'adding', text: TEXT, adding: ADDING },
        { type: 'add-failed', problem: 'repeat-limit' },
      );

      // Then
      expect(next).toEqual({
        status: 'reviewing',
        text: TEXT,
        review: REVIEW,
        hasRepeatLimit: true,
      });
    });

    it('적다가 카테고리가 지워졌으면 고친 카드로 고르던 자리에 돌아간다', () => {
      // Given
      const adding: QuickVoiceState = { status: 'adding', text: TEXT, adding: ADDING };
      const plan = createPlanReviewDraft(createTodoPlan(NEW_TODO));

      // When
      const next = QuickVoicePolicy.transition(adding, { type: 'choose-again', plan });

      // Then
      expect(next).toEqual({
        status: 'reviewing',
        text: TEXT,
        review: { plan, isCharged: true },
        hasRepeatLimit: false,
      });
    });

    it('하나만 적다 반복 한도에 걸리면 반복을 빼고 한 번만 적을 수 있다', () => {
      // Given
      const repeating = createPlannedTodo({
        repeat: { frequency: 'DAILY', end: { type: 'NEVER' } },
      });
      const failed = QuickVoicePolicy.transition(
        {
          status: 'adding',
          text: TEXT,
          adding: { origin: 'spoken', actions: [repeating], review: null },
        },
        { type: 'add-failed', problem: 'repeat-limit' },
      );

      // When
      const once = QuickVoicePolicy.transition(failed, { type: 'add-once' });

      // Then
      expect(failed).toMatchObject({ status: 'add-failed', problem: 'repeat-limit' });
      expect(once).toMatchObject({
        status: 'adding',
        adding: { actions: [{ ...repeating, repeat: null }] },
      });
    });

    it.each([
      [true, { status: 'reopenable', text: TEXT, cause: 'set-aside' }],
      [false, RESTING],
    ] as const)('되돌렸을 때 횟수를 썼으면(%s) 결과를 다시 열 수 있다', (isCharged, expected) => {
      // When
      const next = QuickVoicePolicy.transition(
        { ...ADDED, isCharged, undo: 'sending' },
        { type: 'undone' },
      );

      // Then
      expect(next).toEqual(expected);
    });

    it('되돌리기를 두 번 눌러도 한 번만 보낸다', () => {
      // Given
      const sending = QuickVoicePolicy.transition(ADDED, { type: 'undo' });

      // When
      const again = QuickVoicePolicy.transition(sending, { type: 'undo' });

      // Then
      expect(sending).toMatchObject({ undo: 'sending' });
      expect(again).toBe(sending);
    });

    it.each([
      { status: 'reading', text: TEXT },
      { status: 'asking-consent', text: TEXT, isRenewal: false },
      { status: 'splitting', text: TEXT },
      { status: 'ai-missed', text: TEXT, kind: 'multiple', miss: MISS },
    ] as const satisfies readonly QuickVoiceState[])(
      '$status일 때 AI 없이 적으면 결과를 고르지 않고 저장하러 간다',
      (state) => {
        // When
        const next = QuickVoicePolicy.transition(state, {
          type: 'add',
          origin: 'spoken',
          actions: [NEW_TODO],
        });

        // Then
        expect(next).toEqual({
          status: 'adding',
          text: TEXT,
          adding: { origin: 'spoken', actions: [NEW_TODO], review: null },
        });
      },
    );

    it('들은 말이 있는 자리는 어디서 닫아도 다시 열 수 있다', () => {
      // Given
      const closable = EVERY_STATE.filter(({ status }) =>
        ['asking-consent', 'ai-missed', 'limit-reached', 'reviewing', 'add-failed'].includes(
          status,
        ),
      );

      // When
      const results = closable.map((state) =>
        QuickVoicePolicy.transition(state, { type: 'dismiss' }),
      );

      // Then
      expect(results).toHaveLength(5);
      expect(new Set(results.map((state) => JSON.stringify(state)))).toEqual(
        new Set([JSON.stringify({ status: 'reopenable', text: TEXT, cause: 'set-aside' })]),
      );
    });

    it.each([
      { type: 'closed', text: '늦은 말', problem: null },
      { type: 'planned', review: REVIEW },
      { type: 'miss-ai', kind: 'multiple', miss: MISS },
      { type: 'added', todos: [createParentTodo()], isCharged: false },
      { type: 'add-failed', problem: 'unconfirmed' },
      { type: 'undone' },
    ] as const satisfies readonly QuickVoiceEvent[])(
      '새로 듣는 동안 늦게 온 $type 답은 상태를 바꾸지 않는다',
      (event) => {
        // Given
        const listening: QuickVoiceState = { status: 'listening', hasWords: true };

        // When
        const next = QuickVoicePolicy.transition(listening, event);

        // Then
        expect(next).toBe(listening);
      },
    );
  });
});
