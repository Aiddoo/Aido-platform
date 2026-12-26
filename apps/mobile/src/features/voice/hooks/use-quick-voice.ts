import { subscribeTodoCreated } from '@src/core/events/todo-created';
import type { SpeechLocale } from '@src/core/ports/speech-recognizer';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useFeedDateKey } from '@src/features/planning/todo/hooks/use-feed-params';
import { useIsAppInBackground } from '@src/shared/hooks/use-is-app-in-background';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useLocalDate } from '@src/shared/providers/local-date-provider';
import { useActionToastDurationMs } from '@src/shared/ui';
import { noop } from 'es-toolkit';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useReducer, useRef } from 'react';
import type { SharedValue } from 'react-native-reanimated';
import { match, P } from 'ts-pattern';

import type { PlanReviewDraft } from '../domains/plan-review-draft.model';
import { type QuickVoiceDraft, QuickVoiceDraftPolicy } from '../domains/quick-voice-draft.model';
import {
  createQuickVoiceState,
  type QuickVoiceEvent,
  QuickVoicePolicy,
  type QuickVoiceState,
} from '../domains/quick-voice.model';
import type { VoiceCaptureStore } from '../stores/voice-capture.store';
import type { ListeningPlaceReader } from './use-listening-place';
import { useQuickVoiceAdd } from './use-quick-voice-add';
import { useQuickVoiceDraft } from './use-quick-voice-draft';
import { useQuickVoiceListening } from './use-quick-voice-listening';
import { useQuickVoiceSplit } from './use-quick-voice-split';

/** 지금 상태와, 듣는 동안 말풍선이 그릴 값 */
export interface QuickVoiceListening {
  state: QuickVoiceState;
  store: Pick<VoiceCaptureStore, 'getSnapshot' | 'subscribe'>;
  level: SharedValue<number>;
  isQuiet: SharedValue<boolean>;
  locale: SpeechLocale;
}

export interface QuickVoiceActions {
  /** 지금 상태에서 고양이를 누르면 할 일 */
  tap: () => void;
  listenAgain: () => void;
  stop: () => void;
  changeLocale: (locale: SpeechLocale) => void;
  startVoiceNote: () => void;
  /** 한도에 닿기 전까지 들은 말로 이어 간다 */
  finishHere: () => void;
  split: () => void;
  agreeToAi: () => void;
  putOffConsent: () => void;
  addAsOne: () => void;
  keepReview: (plan: PlanReviewDraft) => void;
  applyPlan: (plan: PlanReviewDraft) => void;
  retryAdd: () => void;
  addOnce: () => void;
  undo: () => void;
  reopen: () => void;
  dismiss: () => void;
  typeInstead: () => void;
}

interface UseQuickVoiceOptions {
  /** 듣던 자리를 떠나면 듣기를 끝낸다 */
  place: ListeningPlaceReader;
}

function reduceQuickVoice(state: QuickVoiceState, event: QuickVoiceEvent): QuickVoiceState {
  return QuickVoicePolicy.transition(state, event);
}

/**
 * 내 할 일 화면에서 말한 것이 할 일이 될 때까지. 상태 하나가 지금 할 일을 정하고, 듣기·나누기·저장은
 * 그 상태에 들어설 때 시작해 벗어날 때 끊는다. 화면은 상태를 그리기만 한다
 */
export function useQuickVoice({
  place,
}: UseQuickVoiceOptions): readonly [QuickVoiceListening, QuickVoiceActions] {
  const accountId = useMyAccountId();
  const { currentTimezone: timeZone } = useLocalDate();
  const [state, send] = useReducer(reduceQuickVoice, undefined, createQuickVoiceState);
  const draft = useQuickVoiceDraft();
  const composer = useSpokenTodoComposer({
    onTyped: draft.discard,
    onLeft: () => {
      const heard = draft.find();
      if (heard != null) {
        send({ type: 'offer-earlier', text: heard.text });
      }
    },
  });
  const [capture, listening] = useQuickVoiceListening({ state, send, draft, place });
  const splitting = useQuickVoiceSplit({ state, send, draft, timeZone });
  const adding = useQuickVoiceAdd({ state, send, draft, timeZone });
  // 저장됐는지 모른 채 직접 입력을 골랐다. 같은 키로 한 번 확인한 뒤에 입력 창을 연다
  const isTypingAfterCheckRef = useRef(false);

  const compose = (text?: string) => {
    isTypingAfterCheckRef.current = false;
    // 입력 창에서 이어 쓰는 말은 다음에 켤 때 스스로 저장하지 않는다
    draft.update((current) => QuickVoiceDraftPolicy.withApplyRequest(current, null));
    send({ type: 'rest' });
    composer.open(text);
  };

  const readHeard = useEffectEvent(() => {
    const heard = draft.find();
    const step = heard == null ? null : splitting.getNextStep(heard);
    if (heard == null || step == null) {
      send({ type: 'rest' });
      return;
    }
    match(step)
      .with('add', adding.addSpoken)
      .with('compose', () => compose(heard.text))
      .otherwise((askingStep) => splitting.startAsking(heard, askingStep));
  });

  const confirmEntitlements = useEffectEvent(splitting.confirmEntitlements);

  useEffect(() => {
    if (state.status === 'opening') {
      confirmEntitlements();
    }
    if (state.status === 'reading') {
      readHeard();
    }
  }, [state.status]);

  const composeAfterCheck = useEffectEvent((text: string) => {
    if (isTypingAfterCheckRef.current) {
      compose(text);
    }
  });
  const failedText = state.status === 'add-failed' ? state.text : null;

  useEffect(() => {
    if (failedText != null) {
      composeAfterCheck(failedText);
    }
  }, [failedText]);

  const offerEarlier = useEffectEvent(() => {
    const offered: QuickVoiceDraft | null = QuickVoicePolicy.isResting(state)
      ? draft.findOffer()
      : null;
    if (offered != null) {
      send({ type: 'offer-earlier', text: offered.text });
    }
  });

  // 앱이 꺼지거나 친구 할 일을 보고 오기 전에 한 말을 다시 열 수 있게 한다
  useEffect(() => {
    if (accountId != null) {
      offerEarlier();
    }
  }, [accountId]);

  const dismiss = () => {
    match(state)
      .with({ status: 'added' }, draft.discard)
      .with({ status: 'reopenable' }, draft.passOffer)
      .otherwise(noop);
    send({ type: 'dismiss' });
    if (state.status === 'mic-blocked') {
      listening.returnToPrevious();
    }
  };

  useNoticeTimeout({ state, isHere: place.isHere, onTimeout: dismiss });

  const actions: QuickVoiceActions = {
    tap: () => {
      match(QuickVoicePolicy.getAvailableAction(state))
        .with('listen', listening.listen)
        .with('stop', listening.stop)
        .with('finish', listening.finish)
        .with(null, noop)
        .exhaustive();
    },
    listenAgain: listening.listen,
    stop: listening.stop,
    changeLocale: listening.changeLocale,
    startVoiceNote: listening.startVoiceNote,
    finishHere: () => send({ type: 'finish-here' }),
    split: splitting.split,
    agreeToAi: splitting.agreeToAi,
    putOffConsent: splitting.putOffConsent,
    addAsOne: () => {
      if (!adding.addAsOne()) {
        compose(draft.find()?.text);
      }
    },
    keepReview: (plan: PlanReviewDraft) => {
      draft.update((current) => QuickVoiceDraftPolicy.withReviewedPlan(current, plan));
    },
    applyPlan: adding.addChosen,
    retryAdd: () => send({ type: 'retry-add' }),
    addOnce: () => send({ type: 'add-once' }),
    undo: () => send({ type: 'undo' }),
    reopen: () => {
      const heard = draft.find();
      splitting.confirmEntitlements();
      send({
        type: 'reopen',
        review: heard?.plan == null ? null : { plan: heard.plan, isCharged: heard.isCharged },
      });
    },
    dismiss,
    typeInstead: () => {
      match(state)
        .with({ status: 'add-failed', problem: 'unconfirmed' }, () => {
          isTypingAfterCheckRef.current = true;
          send({ type: 'retry-add' });
        })
        .with({ status: P.union('opening', 'listening') }, () => {
          const hasWords = state.status === 'listening' && state.hasWords;
          listening.stop();
          compose(hasWords ? draft.find()?.text : undefined);
        })
        .with({ text: P.string }, ({ text }) => compose(text))
        .otherwise(() => compose());
    },
  };

  return [{ ...capture, state }, actions];
}

/** 다시 열기·되돌리기를 보이는 시간. 앱 뒤에 있는 동안은 세지 않는다 */
function useNoticeTimeout({
  state,
  isHere,
  onTimeout,
}: {
  state: QuickVoiceState;
  isHere: boolean;
  onTimeout: () => void;
}) {
  const isAppInBackground = useIsAppInBackground();
  const durationMs = useActionToastDurationMs();
  const undo = state.status === 'added' ? state.undo : null;
  // 되돌리기는 고양이가 가려지면 위쪽 알림이 이어 보이므로 다른 화면에서도 같은 시간을 센다
  const isNoticeShown = state.status === 'reopenable' ? isHere : undo != null && undo !== 'sending';
  const isTimed = isNoticeShown && !isAppInBackground;
  const handleTimeout = useEffectEvent(onTimeout);

  useEffect(() => {
    if (!isTimed) {
      return;
    }
    const timer = setTimeout(() => handleTimeout(), durationMs);

    return () => clearTimeout(timer);
  }, [isTimed, state.status, undo, durationMs]);
}

interface UseSpokenTodoComposerOptions {
  /** 채운 말로 할 일을 만들었다 */
  onTyped: () => void;
  /** 만들지 않고 창을 닫았다 */
  onLeft: () => void;
}

/** 들은 말을 채운 입력 창을 연다. 열어 둔 동안 만든 할 일만 그 말로 만든 것으로 본다 */
function useSpokenTodoComposer({ onTyped, onLeft }: UseSpokenTodoComposerOptions) {
  const router = useRouter();
  const isFocused = useIsFocused();
  const pushOnce = useSingleTap(router.push);
  const [date] = useFeedDateKey();
  const isTypingRef = useRef(false);
  const handleCreated = useEffectEvent(() => {
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTyped();
    }
  });

  const handleReturn = useEffectEvent(() => {
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onLeft();
    }
  });

  useEffect(() => subscribeTodoCreated(() => handleCreated()), []);
  useEffect(() => {
    if (isFocused) {
      handleReturn();
    }
  }, [isFocused]);

  return {
    open: (title?: string) => {
      isTypingRef.current = title != null;
      pushOnce({ pathname: '/todo/new', params: { date, title } });
    },
  };
}
