import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { match, P } from 'ts-pattern';

import { type PlanReviewDraft, PlanReviewDraftPolicy } from './plan-review-draft.model';
import { type PlannedAction, PlannedActionPolicy } from './planned-action.model';
import type { QuickVoiceNextStep } from './quick-voice-draft.model';
import type { MicProblem } from './voice-capture.model';
import type { AddingProblem } from './voice.error';

/** 듣기를 닫는 까닭. 모르면 나갈 곳을 고를 수 없다. 전화·Siri가 끼어든 것은 떠난 것과 같다 */
export type ClosingReason = 'finished' | 'stopped' | 'left' | 'limit' | 'failed';

/** 휴대폰이 할 일 하나로 읽지 못해 AI가 읽어야 하는 까닭 */
export type AiReadingReason = 'several-todos' | 'unread-date';

/** `spoken`은 하나로 읽은 말, `whole`은 여러 개로 들렸지만 그대로 하나로 적은 말, `plan`은 AI가 나눈 결과다 */
export type AddingOrigin = 'spoken' | 'whole' | 'plan';

interface AskingAi {
  text: string;
  reason: AiReadingReason;
}

/** AI가 나눈 결과와 그것을 고르는 중인 값 */
export interface Review {
  plan: PlanReviewDraft;
  isCharged: boolean;
}

/** 저장하러 보낸 그대로다. 다시 보낼 때 하나라도 달라지면 두 번 적힌다 */
export interface Adding {
  origin: AddingOrigin;
  actions: readonly PlannedAction[];
  /** 나눈 결과를 고르던 자리. 한 줄로 적은 말은 null이다 */
  review: Review | null;
}

export interface SplitFailure {
  isOffline: boolean;
  /** 서버가 차감하지 않았다고 알렸거나 보내지 않았다 */
  isFreeOfCharge: boolean;
  /** 같은 말을 다시 보내면 될 수 있다 */
  canRetry: boolean;
}

/** 고양이에게 말한 뒤 할 일이 될 때까지 한 번에 하나인 상태 */
export type QuickVoiceState =
  | { status: 'resting' }
  | { status: 'asking-permission' }
  | { status: 'opening' }
  /** 글자는 듣기 저장소에 있다. 여기에는 말이 들렸는지만 둔다 */
  | { status: 'listening'; hasWords: boolean }
  | { status: 'closing'; reason: ClosingReason }
  | { status: 'reading'; text: string }
  /** 사람이 답해야 이어진다 */
  | {
      status: 'asking-split' | 'asking-consent' | 'quota-used-up';
      text: string;
      reason: AiReadingReason;
    }
  | { status: 'splitting'; text: string; reason: AiReadingReason }
  | { status: 'split-failed'; text: string; reason: AiReadingReason; failure: SplitFailure }
  | { status: 'reviewing'; text: string; review: Review; hasRepeatLimit: boolean }
  | { status: 'adding'; text: string; adding: Adding }
  | { status: 'add-failed'; text: string; adding: Adding; problem: AddingProblem }
  | {
      status: 'added';
      text: string;
      origin: AddingOrigin;
      todos: readonly Todo[];
      isCharged: boolean;
      undo: 'available' | 'sending' | 'failed';
    }
  /** `earlier`는 앱을 껐다 켜기 전에 한 말이다 */
  | { status: 'reopenable'; text: string; cause: 'set-aside' | 'earlier' }
  | { status: 'limit-reached'; limit: 'duration' | 'length'; text: string }
  | { status: 'mic-blocked'; problem: MicProblem | 'nothing-heard' };

export type QuickVoiceEvent =
  | { type: 'ask-permission' }
  | { type: 'open' }
  /** 권한을 받지 못했다 */
  | { type: 'refuse-permission' }
  | { type: 'start' }
  | { type: 'hear' }
  | { type: 'close'; reason: ClosingReason }
  | { type: 'closed'; text: string; problem: MicProblem | null }
  | { type: 'finish-here' }
  | { type: 'read'; step: Exclude<QuickVoiceNextStep, 'add'>; reason: AiReadingReason }
  | { type: 'ask-consent' }
  | { type: 'decline-consent' }
  | { type: 'split' }
  | { type: 'planned'; review: Review }
  | { type: 'split-failed'; failure: SplitFailure }
  | { type: 'use-up-quota' }
  | { type: 'add'; origin: Exclude<AddingOrigin, 'plan'>; actions: readonly PlannedAction[] }
  /** 고르는 동안 고친 카드까지 함께 온다 */
  | { type: 'add-chosen'; plan: PlanReviewDraft; actions: readonly PlannedAction[] }
  | { type: 'retry-add' }
  /** 반복이 한도에 걸렸다. 반복 없이 한 번만 적는다 */
  | { type: 'add-once' }
  | { type: 'added'; todos: readonly Todo[]; isCharged: boolean }
  | { type: 'add-failed'; problem: AddingProblem }
  /** 고른 카테고리가 지워져 고르던 자리로 돌아간다 */
  | { type: 'choose-again'; plan: PlanReviewDraft }
  | { type: 'undo' }
  | { type: 'undone' }
  | { type: 'undo-failed' }
  | { type: 'offer-earlier'; text: string }
  | { type: 'reopen'; review: Review | null }
  /** 쪽지를 닫거나 보여 준 시간이 끝났다 */
  | { type: 'dismiss' }
  /** 입력 창이나 녹음 화면으로 이어 갔거나, 마칠 것이 없다 */
  | { type: 'rest' };

/** 지금 말하기에 할 수 있는 일 하나 */
export type QuickVoiceAction = 'listen' | 'stop' | 'finish';

/** 지금 화면이 듣기에 맞는 자리인지 보는 값 */
export interface ListeningPlace {
  isMyTodoList: boolean;
  /** 그 화면이 맨 앞이고 덮은 것이 없다 */
  isFrontmost: boolean;
  isAppInForeground: boolean;
}

const RESTING: QuickVoiceState = { status: 'resting' };

export function createQuickVoiceState(): QuickVoiceState {
  return RESTING;
}

function toClosedState(
  { reason }: Extract<QuickVoiceState, { status: 'closing' }>,
  { text, problem }: Extract<QuickVoiceEvent, { type: 'closed' }>,
): QuickVoiceState {
  const hasWords = text !== '';
  return match(reason)
    .returnType<QuickVoiceState>()
    .with('finished', 'failed', () =>
      hasWords
        ? { status: 'reading', text }
        : { status: 'mic-blocked', problem: problem ?? 'nothing-heard' },
    )
    .with('limit', () =>
      hasWords
        ? { status: 'limit-reached', limit: 'duration', text }
        : { status: 'mic-blocked', problem: 'nothing-heard' },
    )
    .with('stopped', 'left', () =>
      hasWords ? { status: 'reopenable', text, cause: 'set-aside' } : RESTING,
    )
    .exhaustive();
}

function toReadState(
  { text }: { text: string },
  { step, reason }: Extract<QuickVoiceEvent, { type: 'read' }>,
): QuickVoiceState {
  return match(step)
    .returnType<QuickVoiceState>()
    .with('compose', () => RESTING)
    .with('suggest-voice-note', () => ({ status: 'limit-reached', limit: 'length', text }))
    .with('ask', () => ({ status: 'asking-split', text, reason }))
    .with('ask-consent', () => ({ status: 'asking-consent', text, reason }))
    .with('quota-used-up', () => ({ status: 'quota-used-up', text, reason }))
    .with('split', () => ({ status: 'splitting', text, reason }))
    .exhaustive();
}

function toPlannedState(
  { text, reason }: AskingAi,
  { review }: Extract<QuickVoiceEvent, { type: 'planned' }>,
): QuickVoiceState {
  const { actions } = review.plan.form;
  if (actions.length === 0) {
    const failure = { isOffline: false, isFreeOfCharge: !review.isCharged, canRetry: true };
    return { status: 'split-failed', text, reason, failure };
  }
  // 이미 있는 할 일 하나만 찾았으면 또 적지 않고 보여 준다
  if (1 < actions.length || actions.some(({ isSelected }) => !isSelected)) {
    return { status: 'reviewing', text, review, hasRepeatLimit: false };
  }
  return {
    status: 'adding',
    text,
    adding: { origin: 'plan', actions: PlanReviewDraftPolicy.getPlannedActions(actions), review },
  };
}

export const QuickVoicePolicy = {
  /** 말하기의 모든 상태 변화. 맞지 않는 때에 온 일은 상태를 바꾸지 않아 늦은 답이 새 말하기를 덮지 못한다 */
  transition(state: QuickVoiceState, event: QuickVoiceEvent): QuickVoiceState {
    return (
      match([state, event] as const)
        .returnType<QuickVoiceState>()
        .with(
          [
            { status: P.union('resting', 'added', 'reopenable', 'mic-blocked', 'reviewing') },
            { type: 'ask-permission' },
          ],
          () => ({ status: 'asking-permission' }),
        )
        .with([{ status: 'asking-permission' }, { type: 'open' }], () => ({ status: 'opening' }))
        .with([{ status: 'asking-permission' }, { type: 'refuse-permission' }], () => ({
          status: 'mic-blocked',
          problem: 'permission-off',
        }))
        .with([{ status: 'opening' }, { type: 'start' }], () => ({
          status: 'listening',
          hasWords: false,
        }))
        .with([{ status: 'listening', hasWords: false }, { type: 'hear' }], () => ({
          status: 'listening',
          hasWords: true,
        }))
        .with(
          [{ status: P.union('opening', 'listening') }, { type: 'close' }],
          ([, { reason }]) => ({ status: 'closing', reason }),
        )
        .with([{ status: 'closing' }, { type: 'closed' }], ([current, closed]) =>
          toClosedState(current, closed),
        )
        .with([{ status: 'limit-reached' }, { type: 'finish-here' }], ([{ text }]) => ({
          status: 'reading',
          text,
        }))
        .with([{ status: 'reading' }, { type: 'read' }], ([current, read]) =>
          toReadState(current, read),
        )
        .with(
          [
            { status: P.union('asking-split', 'splitting', 'split-failed', 'quota-used-up') },
            { type: 'ask-consent' },
          ],
          ([{ text, reason }]) => ({ status: 'asking-consent', text, reason }),
        )
        .with(
          [{ status: 'asking-consent' }, { type: 'decline-consent' }],
          ([{ text, reason }]) => ({ status: 'asking-split', text, reason }),
        )
        .with(
          [
            { status: P.union('asking-split', 'asking-consent', 'quota-used-up', 'split-failed') },
            { type: 'split' },
          ],
          ([{ text, reason }]) => ({ status: 'splitting', text, reason }),
        )
        .with([{ status: 'splitting' }, { type: 'planned' }], ([current, planned]) =>
          toPlannedState(current, planned),
        )
        .with(
          [{ status: 'splitting' }, { type: 'split-failed' }],
          ([{ text, reason }, { failure }]) => ({ status: 'split-failed', text, reason, failure }),
        )
        .with(
          [
            { status: P.union('asking-split', 'asking-consent', 'splitting', 'split-failed') },
            { type: 'use-up-quota' },
          ],
          ([{ text, reason }]) => ({ status: 'quota-used-up', text, reason }),
        )
        .with(
          [
            { status: P.union('reading', 'asking-split', 'quota-used-up', 'split-failed') },
            { type: 'add' },
          ],
          ([{ text }, { origin, actions }]) => ({
            status: 'adding',
            text,
            adding: { origin, actions, review: null },
          }),
        )
        .with(
          [{ status: 'reviewing' }, { type: 'add-chosen' }],
          ([{ text, review }, { plan, actions }]) => ({
            status: 'adding',
            text,
            adding: { origin: 'plan', actions, review: { ...review, plan } },
          }),
        )
        .with(
          [
            { status: 'add-failed', problem: P.union('not-sent', 'unconfirmed') },
            { type: 'retry-add' },
          ],
          ([{ text, adding }]) => ({ status: 'adding', text, adding }),
        )
        .with(
          [{ status: 'add-failed', problem: 'repeat-limit' }, { type: 'add-once' }],
          ([{ text, adding }]) => ({
            status: 'adding',
            text,
            adding: {
              ...adding,
              actions: adding.actions.map((action) => PlannedActionPolicy.withoutRepeat(action)),
            },
          }),
        )
        .with(
          [{ status: 'adding' }, { type: 'added' }],
          ([{ text, adding }, { todos, isCharged }]) => ({
            status: 'added',
            text,
            origin: adding.origin,
            todos,
            isCharged,
            undo: 'available',
          }),
        )
        // 여럿 가운데 어느 반복이 넘쳤는지 서버가 알려 주지 않는다. 고르는 자리로 돌려보내 고치게 한다
        .with([{ status: 'adding' }, { type: 'add-failed' }], ([{ text, adding }, { problem }]) =>
          problem === 'repeat-limit' && adding.review != null && 1 < adding.actions.length
            ? { status: 'reviewing', text, review: adding.review, hasRepeatLimit: true }
            : { status: 'add-failed', text, adding, problem },
        )
        .with(
          [{ status: 'adding', adding: { review: P.nonNullable } }, { type: 'choose-again' }],
          ([{ text, adding }, { plan }]) => ({
            status: 'reviewing',
            text,
            review: { ...adding.review, plan },
            hasRepeatLimit: false,
          }),
        )
        .with([{ status: 'added', undo: P.not('sending') }, { type: 'undo' }], ([current]) => ({
          ...current,
          undo: 'sending',
        }))
        .with([{ status: 'added' }, { type: 'undo-failed' }], ([current]) => ({
          ...current,
          undo: 'failed',
        }))
        // 이미 차감한 결과는 다시 고를 수 있게 돌려준다. 차감 없는 말은 되돌리면 끝이다
        .with([{ status: 'added' }, { type: 'undone' }], ([{ text, isCharged }]) =>
          isCharged ? { status: 'reopenable', text, cause: 'set-aside' } : RESTING,
        )
        .with([{ status: 'resting' }, { type: 'offer-earlier' }], ([, { text }]) => ({
          status: 'reopenable',
          text,
          cause: 'earlier',
        }))
        .with([{ status: 'reopenable' }, { type: 'reopen' }], ([{ text }, { review }]) =>
          review == null
            ? { status: 'reading', text }
            : { status: 'reviewing', text, review, hasRepeatLimit: false },
        )
        .with(
          [
            {
              status: P.union(
                'asking-split',
                'asking-consent',
                'quota-used-up',
                'split-failed',
                'limit-reached',
                'reviewing',
                'add-failed',
              ),
            },
            { type: 'dismiss' },
          ],
          ([{ text }]) => ({ status: 'reopenable', text, cause: 'set-aside' }),
        )
        .with(
          [{ status: P.union('added', 'reopenable', 'mic-blocked') }, { type: 'dismiss' }],
          () => RESTING,
        )
        .with([P._, { type: 'rest' }], () => RESTING)
        .otherwise(([current]) => current)
    );
  },

  /** 지금은 기다리는 일만 있으면 null이다 */
  getAvailableAction(state: QuickVoiceState): QuickVoiceAction | null {
    return (
      match(state)
        .returnType<QuickVoiceAction | null>()
        .with({ status: P.union('resting', 'reopenable', 'mic-blocked') }, () => 'listen')
        // 지우는 답을 기다리는 동안 새로 들으면 되돌린 결과를 보일 곳이 없다
        .with({ status: 'added' }, ({ undo }) => (undo === 'sending' ? null : 'listen'))
        .with({ status: 'opening' }, { status: 'listening', hasWords: false }, () => 'stop')
        .with({ status: 'listening', hasWords: true }, () => 'finish')
        .otherwise(() => null)
    );
  },

  /** 마이크를 열려는 때마다 묻는다: 누를 때, 권한 답을 받은 뒤, 마이크를 열기 바로 전 */
  canListen(state: QuickVoiceState, place: ListeningPlace): boolean {
    const isAboutToListen =
      this.getAvailableAction(state) === 'listen' ||
      state.status === 'asking-permission' ||
      state.status === 'opening' ||
      state.status === 'reviewing';
    return isAboutToListen && place.isMyTodoList && place.isFrontmost && place.isAppInForeground;
  },

  isMicOpen(state: QuickVoiceState): boolean {
    return state.status === 'opening' || state.status === 'listening';
  },

  isResting(state: QuickVoiceState): boolean {
    return state.status === 'resting';
  },
};
