import { useLogger, useSpeechRecognizer } from '@src/bootstrap/providers/di-context';
import type { SpeechLocale } from '@src/core/ports/speech-recognizer';
import { useFeedDateKey } from '@src/features/planning/todo/hooks/use-feed-params';
import { useTrack } from '@src/shared/analytics';
import { getNowInstant } from '@src/shared/date/clock';
import { getErrorMessage } from '@src/shared/errors/to-error';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { useTranslation } from '@src/shared/i18n';
import { useAppToast } from '@src/shared/ui';
import { getOsPermissionAccess } from '@src/shared/utils/get-os-permission-access';
import { noop } from 'es-toolkit';
import { type Dispatch, useEffect, useEffectEvent, useRef } from 'react';
import { match, P } from 'ts-pattern';

import { VOICE_LOG_EVENT } from '../constants/voice-log-events';
import { NOTHING_HEARD_TIMEOUT_MS, QUICK_CAPTURE_MAX_SECONDS } from '../constants/voice.constants';
import { QuickVoiceDraftPolicy } from '../domains/quick-voice-draft.model';
import {
  type ClosingReason,
  type QuickVoiceEvent,
  QuickVoicePolicy,
  type QuickVoiceState,
} from '../domains/quick-voice.model';
import { type MicProblem, VoiceCapturePolicy } from '../domains/voice-capture.model';
import { createVoiceTranscript, VoiceTranscriptPolicy } from '../domains/voice-transcript.model';
import { useContinueAsVoiceNote } from './use-continue-as-voice-note';
import { useEnsureMicrophonePermission } from './use-ensure-microphone-permission';
import type { ListeningPlaceReader } from './use-listening-place';
import type { QuickVoiceDraftStore } from './use-quick-voice-draft';
import { useReadSpeechContext } from './use-read-speech-context';
import { useRecognitionLanguage } from './use-recognition-language';
import { useVoiceCaptureSession } from './use-voice-capture-session';
import { useVoiceCaptureState } from './use-voice-capture-state';

interface UseQuickVoiceListeningOptions {
  state: QuickVoiceState;
  send: Dispatch<QuickVoiceEvent>;
  draft: QuickVoiceDraftStore;
  place: ListeningPlaceReader;
}

/** 권한을 묻고 마이크를 열어 들은 말을 넘긴다. 마이크를 닫은 까닭과 글자는 모두 여기서 상태로 바뀐다 */
export function useQuickVoiceListening({
  state,
  send,
  draft,
  place,
}: UseQuickVoiceListeningOptions) {
  const { trackEvent } = useTrack();
  const getSpeechContext = useReadSpeechContext();
  const reportUnexpectedError = useReportUnexpectedError('voice');
  const speechRecognizer = useSpeechRecognizer();
  const [dateKey] = useFeedDateKey();
  // 마이크가 실패한 까닭. 닫힌 뒤 들은 말이 없을 때만 보인다
  const problemRef = useRef<MicProblem | null>(null);
  const heardMsRef = useRef(0);
  const isRelisteningFromReviewRef = useRef(false);

  const [capture, session] = useVoiceCaptureSession({
    entry: 'feed_voice_button',
    maxSeconds: QUICK_CAPTURE_MAX_SECONDS,
    // 멈춘 상태를 아래 followCapture가 보고 한도로 닫는다
    onLimitReached: noop,
    onHeard: (transcript) => {
      draft.keepHeard(VoiceTranscriptPolicy.getTranscriptText(transcript));
      if (state.status !== 'listening' || !state.hasWords) {
        send({ type: 'hear' });
      }
    },
    onCaptured: (text) => {
      heardMsRef.current = session.getElapsedMs();
      draft.finishHeard(text);
      send({ type: 'close', reason: 'finished' });
      send({ type: 'closed', text, problem: problemRef.current });
    },
  });
  const captureStatus = useVoiceCaptureState(capture.store, ({ status }) => status);
  const [locale, language] = useListeningLanguage({ onChange: session.changeLocale });

  const isMicOpen = QuickVoicePolicy.isMicOpen(state);

  /** 새 말이 들리기 전에 그만뒀다. 앞에서 듣거나 나눈 것이 있으면 그 자리로 돌아간다 */
  const returnToPrevious = () => {
    const previous = draft.find();
    if (
      previous == null ||
      QuickVoiceDraftPolicy.getRecovery(previous, getNowInstant()) !== 'offer'
    ) {
      return;
    }
    send({ type: 'offer-earlier', text: previous.text });
    if (isRelisteningFromReviewRef.current && previous.plan != null) {
      send({
        type: 'reopen',
        review: { plan: previous.plan, isCharged: previous.isCharged },
      });
    }
  };

  /** 마지막 글자를 기다리지 않고 마이크를 놓는다. 지금까지 들은 말은 남긴다 */
  const setAside = (reason: Extract<ClosingReason, 'stopped' | 'left'>) => {
    const text = VoiceTranscriptPolicy.getTranscriptText(
      VoiceTranscriptPolicy.withInterimFinalized(capture.store.getSnapshot().transcript),
    );
    heardMsRef.current = session.getElapsedMs();
    if (text !== '') {
      draft.finishHeard(text);
    }
    send({ type: 'close', reason });
    session.cancel();
    send({ type: 'closed', text, problem: null });
    if (text === '') {
      returnToPrevious();
    }
  };

  const listen = () => {
    trackEvent('voice_capture_start_tapped', { mode: 'quick', entry: 'feed_voice_button' });
    if (!QuickVoicePolicy.canListen(state, place.getPlace())) {
      return;
    }
    if (state.status === 'added') {
      draft.discard();
    }
    isRelisteningFromReviewRef.current = state.status === 'reviewing';
    send({ type: 'ask-permission' });
  };

  const askPermission = useEffectEvent(async () => {
    const current = await speechRecognizer.getPermission('quick', locale);
    if (getOsPermissionAccess(current) !== 'ask') {
      return current.status === 'granted';
    }
    const { status } = await speechRecognizer.requestPermission('quick', locale);
    trackEvent('voice_permission_requested', {
      mode: 'quick',
      status: status === 'granted' ? 'granted' : 'denied',
    });
    return status === 'granted';
  });

  const settlePermission = useEffectEvent((isGranted: boolean) => {
    if (!isGranted) {
      send({ type: 'refuse-permission' });
      return;
    }
    // 권한 창이 떠 있으면 Android는 앱이 뒤에 있다고 알린다. 마이크를 열기 바로 전에 다시 본다
    const canListen = QuickVoicePolicy.canListen(state, {
      ...place.getPlace(),
      isAppInForeground: true,
    });
    send(canListen ? { type: 'open' } : { type: 'rest' });
  });

  const handlePermissionFailure = useEffectEvent((error: unknown) => {
    reportUnexpectedError(error);
    send({ type: 'refuse-permission' });
  });

  useEffect(() => {
    if (state.status !== 'asking-permission') {
      return;
    }
    const request = new AbortController();
    askPermission().then(
      (isGranted) => {
        if (!request.signal.aborted) {
          settlePermission(isGranted);
        }
      },
      (error: unknown) => {
        if (!request.signal.aborted) {
          handlePermissionFailure(error);
        }
      },
    );

    return () => request.abort();
  }, [state.status]);

  const canStillListen = useEffectEvent(() => {
    const canListen = QuickVoicePolicy.canListen(state, place.getPlace());
    if (!canListen) {
      send({ type: 'close', reason: 'left' });
      send({ type: 'closed', text: '', problem: null });
    }
    return canListen;
  });

  const openMic = useEffectEvent(() => {
    // 앞에서 멈춘 채 남은 듣기가 있으면 새로 열 수 없다
    if (capture.store.getSnapshot().status !== 'idle') {
      session.cancel();
    }
    problemRef.current = null;
    language.settle();
    draft.startNew();
    session.begin({
      locale,
      hintWords: getSpeechContext(),
      recordingDirectory: null,
      canOpen: () => canStillListen(),
    });
  });

  useEffect(() => {
    if (state.status === 'opening') {
      openMic();
    }
  }, [state.status]);

  const followCapture = useEffectEvent(() => {
    const snapshot = capture.store.getSnapshot();
    match(snapshot)
      .with({ status: P.union('preparing', 'captured') }, noop)
      .with({ status: 'listening' }, ({ transcript }) => {
        send({ type: 'start' });
        if (!VoiceTranscriptPolicy.isTranscriptEmpty(transcript)) {
          send({ type: 'hear' });
        }
      })
      .with({ status: 'finalizing' }, () => send({ type: 'close', reason: 'finished' }))
      .with({ status: 'paused', cause: 'limit' }, () => {
        send({ type: 'close', reason: 'limit' });
        session.finish();
      })
      .with({ status: 'paused' }, () => {
        if (isMicOpen) {
          setAside('left');
        }
      })
      .with({ status: 'failed' }, (failed) => {
        problemRef.current = VoiceCapturePolicy.findProblem(failed);
        // 바꾼 언어를 들을 수 없으면 듣던 언어로 돌아가 이어 듣는다
        if (problemRef.current === 'language-missing' && language.canRestore()) {
          problemRef.current = null;
          language.restore().then(session.resume);
          return;
        }
        send({ type: 'close', reason: 'failed' });
        session.finish();
      })
      .with({ status: 'idle' }, () => {
        send({ type: 'close', reason: 'finished' });
        send({ type: 'closed', text: '', problem: problemRef.current });
      })
      .exhaustive();
  });

  useEffect(() => {
    followCapture();
  }, [captureStatus]);

  const isWaitingForWords = state.status === 'listening' && !state.hasWords;
  const giveUpWaiting = useEffectEvent(() => session.finish());

  useEffect(() => {
    if (!isWaitingForWords) {
      return;
    }
    const timer = setTimeout(() => giveUpWaiting(), NOTHING_HEARD_TIMEOUT_MS);

    return () => clearTimeout(timer);
  }, [isWaitingForWords]);

  const leave = useEffectEvent(() => {
    if (isMicOpen) {
      setAside('left');
    }
  });

  // 듣는 동안 탭·시트·키보드로 자리를 떠나거나 다른 날짜로 가면 끝낸다
  useEffect(() => {
    if (!place.isHere) {
      leave();
    }
  }, [place.isHere, isMicOpen]);
  useEffect(() => {
    leave();
  }, [dateKey]);

  const continueAsVoiceNote = useContinueAsVoiceNote();

  const startVoiceNote = async () => {
    if (continueAsVoiceNote == null) {
      return;
    }
    const text = match(state)
      .with({ status: 'listening' }, () => {
        const { transcript } = capture.store.getSnapshot();
        heardMsRef.current = session.getElapsedMs();
        return VoiceTranscriptPolicy.getTranscriptText(transcript);
      })
      .with({ status: 'limit-reached' }, (reached) => reached.text)
      .otherwise(() => '');
    if (text !== '') {
      draft.finishHeard(text);
    }
    // 한도와 동의를 묻는 동안 마이크를 쥐고 있지 않는다
    send({ type: 'rest' });
    session.interrupt();

    const { isHandedOff } = await continueAsVoiceNote({
      locale,
      heard: {
        transcript: createVoiceTranscript({ sentences: text === '' ? [] : [text] }),
        elapsedMs: text === '' ? 0 : heardMsRef.current,
      },
      onHandOff: ({ isTextKept }) => {
        session.handOff();
        if (isTextKept && text !== '') {
          draft.discard();
        }
      },
    });
    if (!isHandedOff) {
      session.cancel();
      if (text !== '') {
        send({ type: 'offer-earlier', text });
      }
    }
  };

  return [
    { ...capture, locale },
    {
      listen,
      finish: session.finish,
      stop: () => setAside('stopped'),
      returnToPrevious,
      changeLocale: language.change,
      startVoiceNote: () => {
        startVoiceNote().catch((error: unknown) => reportUnexpectedError(error));
      },
    },
  ] as const;
}

interface UseListeningLanguageOptions {
  /** 듣는 중이면 다음 구간부터 새 언어로 듣는다 */
  onChange: (locale: SpeechLocale) => Promise<void>;
}

/** 언어마다 필요한 권한이 달라 허용된 뒤에만 바꾼다. 거절하면 듣던 언어로 이어 간다 */
function useListeningLanguage({ onChange }: UseListeningLanguageOptions) {
  const { t } = useTranslation('voice');
  const logger = useLogger();
  const toast = useAppToast();
  const [locale, setLocale] = useRecognitionLanguage();
  const ensureMicrophonePermission = useEnsureMicrophonePermission();
  // 이번에 듣는 동안 바꾸기 전의 언어
  const previousLocaleRef = useRef<SpeechLocale | null>(null);

  const handleFailure = (error: unknown) => {
    logger.warn(VOICE_LOG_EVENT.LANGUAGE_CHANGE_FAILED, { error: getErrorMessage(error) });
    toast.error(t('listening.languageChangeFailed'));
  };

  const change = (nextLocale: SpeechLocale) => {
    ensureMicrophonePermission('quick', nextLocale)
      .then((isGranted) => {
        if (!isGranted) {
          return;
        }
        previousLocaleRef.current = locale;
        setLocale(nextLocale);
        return onChange(nextLocale);
      })
      .catch(handleFailure);
  };

  const restore = async () => {
    const previousLocale = previousLocaleRef.current;
    previousLocaleRef.current = null;
    if (previousLocale == null) {
      return;
    }
    toast.error(t('listening.languageChangeFailed'));
    setLocale(previousLocale);
    await onChange(previousLocale).catch(handleFailure);
  };

  return [
    locale,
    {
      change,
      canRestore: () => previousLocaleRef.current != null,
      restore,
      /** 새로 듣기 시작한다. 앞에서 바꾼 언어를 되돌리지 않는다 */
      settle: () => {
        previousLocaleRef.current = null;
      },
    },
  ] as const;
}
