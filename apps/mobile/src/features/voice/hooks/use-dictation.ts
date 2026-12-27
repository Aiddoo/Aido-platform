import { useAppLifecycle, useSpeechRecognizer } from '@src/bootstrap/providers/di-context';
import type { SpeechErrorCode } from '@src/core/ports/speech-recognizer';
import { getNowInstant } from '@src/shared/date/clock';
import { toEpochMs } from '@src/shared/date/instant';
import { useIsUnmountedRef } from '@src/shared/hooks/use-is-unmounted-ref';
import { useLocaleContext } from '@src/shared/hooks/use-locale-context';
import { useOnScreenBlur } from '@src/shared/hooks/use-on-screen-blur';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { tDynamic } from '@src/shared/i18n';
import { useAppToast } from '@src/shared/ui';
import { noop } from 'es-toolkit';
import { useEffect, useRef, useState } from 'react';
import { match } from 'ts-pattern';

import { RECOGNIZER_END_TIMEOUT_MS } from '../constants/voice.constants';
import { VoiceRecognizerSession } from '../services/voice-recognizer.session';
import { useEnsureMicrophonePermission } from './use-ensure-microphone-permission';
import { useOnMicrophoneLeave } from './use-on-microphone-leave';
import { useSpeechEvent } from './use-speech-event';

interface UseDictationOptions {
  /** 인식 중 글자가 바뀔 때마다 지금까지 들은 문장 전체를 준다 */
  onResult: (transcript: string) => void;
}

interface DictationActions {
  start: () => Promise<void>;
  stop: () => void;
}

/** `opening`은 권한을 묻거나 인식기의 시작을, `closing`은 멈추라고 한 뒤 `end`를 기다린다 */
type DictationStatus = 'idle' | 'opening' | 'listening' | 'closing' | 'failed';

function getSpeechErrorMessage(code: SpeechErrorCode) {
  return tDynamic('common', `speechErrors.${code}`, tDynamic('common', 'speechErrors.unknown'));
}

/** 인식기 이벤트는 앱 전체에 하나라 이 훅이 연 구간만 받는다. 화면이 가려지거나 내려가면 마이크를 놓는다 */
export function useDictation({ onResult }: UseDictationOptions) {
  const speechRecognizer = useSpeechRecognizer();
  const appLifecycle = useAppLifecycle();
  const ensureMicrophonePermission = useEnsureMicrophonePermission();
  const toast = useAppToast();
  const reportUnexpectedError = useReportUnexpectedError('voice');
  const { speechLocale } = useLocaleContext();
  const [status, { getStatus, changeStatus }] = useDictationStatus();
  const [recognizer] = useState(
    () =>
      new VoiceRecognizerSession({
        speechRecognizer,
        isAwaitingStart: () => getStatus() === 'opening',
      }),
  );
  const isUnmountedRef = useIsUnmountedRef();

  const leave = () => {
    // 권한 창만 떠도 Android는 앱이 뒤로 갔다고 알린다. 아직 열지 않았으면 놓을 마이크가 없다
    if (!recognizer.isRunning()) {
      return;
    }
    recognizer.dispose();
    changeStatus('idle');
  };

  const handleStart = () => {
    recognizer.noteStarted(toEpochMs(getNowInstant()));
    // 권한을 묻는 사이 앱이 뒤로 갔으면 뒤늦은 시작 신호로 몰래 듣지 않는다
    if (appLifecycle.getCurrentState() === 'background') {
      leave();
      return;
    }
    if (getStatus() === 'opening') {
      changeStatus('listening');
    }
  };

  const handleError = (code: SpeechErrorCode) => {
    // Android 인식기는 stop 뒤에 마지막 결과 대신 client를 줄 수 있다. 내가 멈춘 것이라 실패가 아니다
    if (code === 'client' && recognizer.isStopRequested()) {
      return;
    }
    if (getStatus() !== 'failed') {
      changeStatus('failed');
      toast.error(getSpeechErrorMessage(code));
    }
    recognizer.releaseAfter(RECOGNIZER_END_TIMEOUT_MS);
  };

  useSpeechEvent((event) => {
    const isMySegment = recognizer.isRunning();
    if ((event.type === 'end' && !recognizer.noteEnded()) || !isMySegment) {
      return;
    }
    match(event)
      .with({ type: 'start' }, handleStart)
      .with({ type: 'result' }, ({ transcript }) => {
        if (transcript.length > 0) {
          onResult(transcript);
        }
      })
      .with({ type: 'error' }, ({ code }) => handleError(code))
      .with({ type: 'end' }, () => {
        // 실패한 구간이 끝나기 전에 다시 눌렀으면 이 `end` 뒤에 연다
        if (recognizer.hasDeferredStart()) {
          recognizer.startDeferred();
          return;
        }
        changeStatus('idle');
      })
      .with(
        { type: 'volume' },
        { type: 'no-match' },
        { type: 'recording-started' },
        { type: 'recording-saved' },
        noop,
      )
      .exhaustive();
  });

  // 위 구독을 먼저 푼 뒤에 끊어야 abort가 보낸 이벤트가 내려가는 화면에 오지 않는다
  useEffect(() => () => recognizer.dispose(), [recognizer]);
  useOnMicrophoneLeave(leave);

  const open = async () => {
    const isGranted = await ensureMicrophonePermission('dictation', speechLocale);
    // 묻는 사이 화면이 내려갔거나 가려져 그만뒀으면 열지 않는다. 열면 아무도 끄지 못한다
    if (isUnmountedRef.current || getStatus() !== 'opening') {
      return;
    }
    if (!isGranted) {
      changeStatus('idle');
      return;
    }
    recognizer.setStartOptions({
      locale: speechLocale,
      mode: 'dictation',
      hintWords: [],
      isOnDevice: false,
      recordingDirectory: null,
    });
    recognizer.startAfterEnd();
  };

  const start = async () => {
    const current = getStatus();
    // 권한을 묻거나 시작을 기다리는 사이 다시 누르면 인식기가 두 번 시작된다
    if (current !== 'idle' && current !== 'failed') {
      return;
    }
    changeStatus('opening');
    // 조건이 든 try는 React Compiler가 이 훅을 건너뛰게 해 실패를 Promise로 받는다
    await open().catch((error: unknown) => {
      changeStatus('failed');
      reportUnexpectedError(error);
      toast.error(getSpeechErrorMessage('unknown'));
    });
  };

  const stop = () => {
    const current = getStatus();
    if (current !== 'opening' && current !== 'listening') {
      return;
    }
    changeStatus('closing');
    recognizer.close({
      releaseAfterMs: RECOGNIZER_END_TIMEOUT_MS,
      onUnanswered: () => changeStatus('idle'),
    });
  };
  useOnScreenBlur(stop);

  const actions: DictationActions = { start, stop };

  return [{ isListening: status === 'listening' || status === 'closing' }, actions] as const;
}

interface DictationStatusActions {
  /** 인식기 이벤트와 타이머는 렌더를 기다리지 않고 방금 바뀐 상태를 읽는다 */
  getStatus: () => DictationStatus;
  changeStatus: (next: DictationStatus) => void;
}

function useDictationStatus(): [DictationStatus, DictationStatusActions] {
  const [status, setStatus] = useState<DictationStatus>('idle');
  const statusRef = useRef(status);

  return [
    status,
    {
      getStatus: () => statusRef.current,
      changeStatus: (next) => {
        statusRef.current = next;
        setStatus(next);
      },
    },
  ];
}
