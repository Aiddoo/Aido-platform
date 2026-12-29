import {
  useHaptics,
  useIdGenerator,
  useSignOutEpoch,
  useSpeechRecognizer,
  useVoiceNoteDraftRepository,
  useVoiceNoteStorageService,
  useVoiceRecordingRepository,
} from '@src/bootstrap/providers/di-context';
import { createEventChannel } from '@src/core/events/event-channel';
import type { SpeechLocale } from '@src/core/ports/speech-recognizer';
import type { VoiceNoteEntry } from '@src/shared/analytics/schemas/voice-analytics-payload.schema';
import { getNowInstant } from '@src/shared/date/clock';
import { useIsUnmountedRef } from '@src/shared/hooks/use-is-unmounted-ref';
import { t } from '@src/shared/i18n';
import { readStoredValue, writeStoredValue } from '@src/shared/storage/define-stored-value';
import { useStoredValueStorage } from '@src/shared/storage/use-stored-value';
import { useConfirmBottomSheet, useAppToast } from '@src/shared/ui';
import { noop } from 'es-toolkit';
import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { SharedValue } from 'react-native-reanimated';
import { match } from 'ts-pattern';

import {
  type VoiceCaptureProgress,
  VoiceCaptureProgressPolicy,
} from '../domains/voice-capture-progress.model';
import {
  VoiceNoteCaptionsPolicy,
  type CaptionResult,
  type VoiceNoteCaptions,
  createVoiceNoteCaptions,
} from '../domains/voice-note-captions.model';
import {
  VoiceNotePolicy,
  type VoiceNote,
  type VoiceNoteSentence,
  createVoiceNote,
} from '../domains/voice-note.model';
import { offlineModelDeclinedStoredValue } from '../schemas/offline-model-declined-storage.schema';
import { VoiceRecordingIntakeSession } from '../services/voice-recording-intake.session';
import { useHoldRecordings } from './use-hold-recordings';
import { useSpeechEvent } from './use-speech-event';
import { type VoiceCaptureControls, useVoiceCaptureSession } from './use-voice-capture-session';
import { useVoiceCaptureTelemetry } from './use-voice-capture-telemetry';

/** 초안을 바로 쓸지(`now`), 잦은 변화를 모아 쓸지(`later`) */
type PersistTiming = 'later' | 'now';
/** 기기에 남겼으면 true다. `later`는 쓰기를 맡기기만 해 늘 true다 */
type PersistDraft = (timing: PersistTiming) => Promise<boolean>;

interface UseVoiceNoteRecordingOptions {
  accountId: string;
  locale: SpeechLocale;
  seedDraftId?: string;
  entry: VoiceNoteEntry;
  /** 서버 한도의 한 번 최대 길이(초). null이면 끝이 없다 */
  maxSeconds: number | null;
  onLimitReached: () => void;
  onFinished: (draftId: string) => void;
  /** 글자도 소리도 남지 않았다 */
  onEmpty: () => void;
  /** 끝까지 녹음할 자리가 없어 시작하지 않았다 */
  onNoSpace: () => void;
}

interface VoiceNoteRecordingView {
  state: VoiceCaptureProgress;
  /** 파형이 UI 스레드에서 읽는 음량 */
  level: SharedValue<number>;
  draftId: string;
  captions: VoiceNoteCaptionSource;
  hasContent: boolean;
  bookmarksMs: readonly number[];
  markCount: number;
  isUnsaved: boolean;
}

export interface VoiceNoteRecordingControls {
  start: (options: { startLocale: SpeechLocale; hintWords: readonly string[] }) => Promise<void>;
  finish: () => void;
  pause: () => void;
  /** 다른 화면이 올라와 듣기를 멈춘다 */
  interrupt: () => void;
  resume: () => void;
  changeLocale: (locale: SpeechLocale) => Promise<void>;
  mark: () => void;
  /** 쓰지 못한 글자를 다시 쓴다. 끝내다 막혔으면 이어서 끝낸다 */
  saveAgain: () => void;
  discard: () => void;
}

export function useVoiceNoteRecording({
  accountId,
  locale,
  seedDraftId,
  entry,
  maxSeconds,
  onLimitReached,
  onFinished,
  onEmpty,
  onNoSpace,
}: UseVoiceNoteRecordingOptions) {
  const [seedNote, baseNote] = useVoiceNoteBase({ accountId, locale, seedDraftId });
  // 저장은 아래의 세션·자막을 읽고, 세션·자막은 바뀔 때 저장을 부른다. 서로 물려 가장 최근 저장을 ref로 잇는다
  const persistRef = useRef<PersistDraft>(() => Promise.resolve(true));
  const [hasRecording, setHasRecording] = useState(baseNote.recordings.length > 0);
  const intake = useRecordingIntake({
    accountId,
    baseNote,
    // 소리는 앱이 뒤로 간 뒤에 온다. Android는 뒤에서 JS 타이머를 멈춰, 미루면 그대로 끈 앱에 소리 기록이 남지 않는다
    onRecordingSaved: () => {
      setHasRecording(true);
      persistRef.current('now');
    },
  });
  const isUnmountedRef = useIsUnmountedRef();
  const [capture, session] = useVoiceCaptureSession({
    entry,
    mode: 'note',
    maxSeconds,
    onLimitReached,
    onCaptured: () =>
      handOffFinishedNote({
        intake,
        persistRef,
        isUnmountedRef,
        onHandedOff: () => onFinished(baseNote.draftId),
      }),
  });
  const state = useSyncExternalStore(capture.store.subscribe, capture.store.getProgress);
  const captions = useVoiceNoteCaptions({
    seedNote,
    getElapsedMs: session.getElapsedMs,
    onChange: () => {
      persistRef.current('later');
    },
  });
  const { isUnsaved, persist, saveAgain } = usePersistDraft({
    accountId,
    baseNote,
    intake,
    captions,
    getElapsedMs: session.getElapsedMs,
    pauseForStorage: session.pauseForStorage,
  });
  useLayoutEffect(() => {
    persistRef.current = persist;
  });
  useNoteSpeechEvents({
    getElapsedMs: session.getElapsedMs,
    captions,
    intake,
    onRecordingStarted: () => setHasRecording(true),
  });
  useFlushDraftWhenStopped({ status: state.status, onStopped: () => persist('now') });
  const handOffSound = useSettleWordless({
    state,
    intake,
    persist,
    onSoundKept: () => {
      if (!isUnmountedRef.current) {
        onFinished(baseNote.draftId);
      }
    },
    onEmpty,
  });
  const start = useStartRecording({
    accountId,
    entry,
    seedNote,
    maxSeconds,
    begin: session.begin,
    onNoSpace,
    isAbandoned: () => isUnmountedRef.current || !intake.canWriteDraft(),
  });

  const recording: VoiceNoteRecordingView = {
    state,
    level: capture.level,
    draftId: baseNote.draftId,
    captions: captions.source,
    hasContent: captions.hasText || hasRecording,
    bookmarksMs: captions.bookmarksMs,
    markCount: captions.markCount,
    isUnsaved,
  };
  const controls: VoiceNoteRecordingControls = {
    start,
    finish: session.finish,
    pause: session.pause,
    interrupt: session.interrupt,
    resume: session.resume,
    changeLocale: session.changeLocale,
    mark: captions.mark,
    saveAgain: () => {
      if (!saveAgain()) {
        return;
      }
      if (state.status === 'idle') {
        handOffSound();
        return;
      }
      session.handOverAgain();
    },
    discard: () => {
      session.cancel();
      intake.discard();
    },
  };

  return [recording, controls] as const;
}

interface UseVoiceNoteBaseOptions {
  accountId: string;
  locale: SpeechLocale;
  seedDraftId: UseVoiceNoteRecordingOptions['seedDraftId'];
}

/** 이어 듣는 초안(새 녹음이면 null)과 이번 녹음이 쓰는 초안의 바탕. 화면에 들어온 순간의 값으로 고정해 녹음 중에 저장된 초안으로 바뀌지 않는다 */
function useVoiceNoteBase({
  accountId,
  locale,
  seedDraftId,
}: UseVoiceNoteBaseOptions): [seedNote: VoiceNote | null, baseNote: VoiceNote] {
  const draftRepository = useVoiceNoteDraftRepository();
  const idGenerator = useIdGenerator();
  const [seedNote] = useState(() =>
    seedDraftId == null ? null : draftRepository.find(accountId, seedDraftId),
  );
  const [baseNote] = useState<VoiceNote>(
    () =>
      seedNote ??
      createVoiceNote({
        draftId: idGenerator.create(),
        locale,
        createdAt: getNowInstant(),
      }),
  );

  return [seedNote, baseNote];
}

interface HandOffFinishedNoteOptions {
  intake: VoiceRecordingIntakeSession;
  /** 파일을 기다린 뒤의 가장 최근 저장을 읽는다 */
  persistRef: RefObject<PersistDraft>;
  isUnmountedRef: RefObject<boolean>;
  onHandedOff: () => void;
}

/** 길게 녹음하기는 고르는 단계가 없다. 녹음 파일까지 받아 초안을 저장하고 넘긴다 */
async function handOffFinishedNote({
  intake,
  persistRef,
  isUnmountedRef,
  onHandedOff,
}: HandOffFinishedNoteOptions): Promise<void> {
  await intake.waitUntilSettled();
  if (!(await persistRef.current('now'))) {
    // 넘기면 글자가 사라진다. 세션이 글자를 든 채 멈추고 화면이 다시 저장하기를 보인다
    throw new Error('들은 글자를 기기에 쓰지 못했다');
  }
  intake.handOff();
  // 끝내는 동안 사용자가 이미 떠났다. 글자는 저장했고 다른 화면에서 끌어오지 않는다
  if (!isUnmountedRef.current) {
    onHandedOff();
  }
}

interface UseRecordingIntakeOptions {
  accountId: string;
  /** 이번 녹음이 쓰는 초안. 이어 녹음이면 앞서 남긴 소리 조각이 들어 있다 */
  baseNote: VoiceNote;
  /** 조각 하나를 초안 이름으로 옮겼다. 화면이 내려간 뒤에도 불린다 */
  onRecordingSaved: () => void;
}

/** 놓을 때 아직 오지 않은 파일이 있으면 세션이 스스로 듣다가(최대 30초) 끝낸다 */
function useRecordingIntake({ accountId, baseNote, onRecordingSaved }: UseRecordingIntakeOptions) {
  const speechRecognizer = useSpeechRecognizer();
  const storage = useVoiceNoteStorageService();
  const draftRepository = useVoiceNoteDraftRepository();
  const recordingRepository = useVoiceRecordingRepository();
  const signOutEpoch = useSignOutEpoch();
  const [intake] = useState(
    () =>
      new VoiceRecordingIntakeSession({
        accountId,
        draftId: baseNote.draftId,
        initialRecordings: baseNote.recordings,
        draftRepository,
        recordingRepository,
        discard: storage.discard,
        signOutEpoch,
        onRecordingSaved,
      }),
  );

  useHoldRecordings(baseNote.draftId);
  useEffect(() => {
    // StrictMode·Fast Refresh로 effect가 다시 돌면 남은 늦은 파일 듣기를 거둬 같은 파일을 두 번 받아 옮기지 않는다
    intake.reclaim(speechRecognizer.subscribe);

    return () => intake.listenForLate(speechRecognizer.subscribe);
  }, [intake, speechRecognizer]);

  return intake;
}

interface UseVoiceNoteCaptionsOptions {
  /** 이어 듣는 초안. 없으면 빈 자막에서 시작한다 */
  seedNote: VoiceNote | null;
  getElapsedMs: () => number;
  /** 자막이 바뀌었다. 초안 저장은 부른 쪽이 맡는다 */
  onChange: () => void;
}

export interface VoiceNoteCaptionSource {
  getSnapshot: () => VoiceNoteCaptions;
  subscribe: (listener: () => void) => () => void;
}

export function useLiveVoiceNoteCaptions(source: VoiceNoteCaptionSource) {
  const captions = useSyncExternalStore(source.subscribe, source.getSnapshot);
  return {
    sentences: VoiceNoteCaptionsPolicy.getSettledSentences(captions),
    interimText: VoiceNoteCaptionsPolicy.getCaptionInterimText(captions),
  };
}

interface VoiceNoteCaptionsView {
  source: VoiceNoteCaptionSource;
  hasText: boolean;
  bookmarksMs: readonly number[];
  markCount: number;
  mark: () => void;
  applyResult: (result: CaptionResult, segmentStartMs: number) => void;
  commitProvisional: () => void;
  getSentencesAt: (nowMs: number) => VoiceNoteSentence[];
}

function useVoiceNoteCaptions({
  seedNote,
  getElapsedMs,
  onChange,
}: UseVoiceNoteCaptionsOptions): VoiceNoteCaptionsView {
  const haptics = useHaptics();
  const [source] = useState(() => {
    const changed = createEventChannel('voice-note-captions');
    let current = createVoiceNoteCaptions(seedNote?.sentences);
    let markCount = VoiceNoteCaptionsPolicy.getMarkedSentenceCount(current);
    return {
      subscribe: changed.subscribe,
      getSnapshot: () => current,
      getMarkCount: () => markCount,
      getBookmarks: () => current.bookmarksMs,
      hasText: () => VoiceNoteCaptionsPolicy.hasCaptionText(current),
      update: (next: VoiceNoteCaptions) => {
        if (next === current) {
          return;
        }
        current = next;
        markCount = VoiceNoteCaptionsPolicy.getMarkedSentenceCount(current);
        changed.emit();
        onChange();
      },
    };
  });
  const { update, getSnapshot, subscribe } = source;
  const hasText = useSyncExternalStore(subscribe, source.hasText);
  const bookmarksMs = useSyncExternalStore(subscribe, source.getBookmarks);
  const markCount = useSyncExternalStore(subscribe, source.getMarkCount);
  return {
    source,
    hasText,
    bookmarksMs,
    markCount,
    mark: () => {
      haptics.selection();
      update(VoiceNoteCaptionsPolicy.withBookmark(getSnapshot(), getElapsedMs()));
    },
    applyResult: (result, segmentStartMs) => {
      update(
        VoiceNoteCaptionsPolicy.applyCaptionResult(getSnapshot(), result, {
          nowMs: getElapsedMs(),
          segmentStartMs,
        }),
      );
    },
    commitProvisional: () => {
      update(VoiceNoteCaptionsPolicy.commitProvisional(getSnapshot(), getElapsedMs()));
    },
    getSentencesAt: (nowMs) => VoiceNoteCaptionsPolicy.getCaptionSentences(getSnapshot(), nowMs),
  };
}

interface UsePersistDraftOptions {
  accountId: string;
  baseNote: VoiceNote;
  intake: VoiceRecordingIntakeSession;
  captions: VoiceNoteCaptionsView;
  getElapsedMs: () => number;
  pauseForStorage: () => void;
}

interface DraftPersistence {
  isUnsaved: boolean;
  persist: PersistDraft;
  /** 자리를 만들지 않고 그대로 다시 쓴다. 썼으면 true다 */
  saveAgain: () => boolean;
}

/** 글자를 쓰지 못하면 듣기를 멈추고, 이 녹음의 마지막 소리 조각을 지운 자리에 한 번 더 쓴다. 그래도 안 되면 글자는 화면에만 남는다 */
function usePersistDraft({
  accountId,
  baseNote,
  intake,
  captions,
  getElapsedMs,
  pauseForStorage,
}: UsePersistDraftOptions): DraftPersistence {
  const draftRepository = useVoiceNoteDraftRepository();
  const [isUnsaved, setIsUnsaved] = useState(false);
  // 자리를 만드는 중이면 함께 기다린다. 소리 조각을 두 번 지우지 않는다
  const recoveryRef = useRef<Promise<boolean> | null>(null);

  const findWritableNote = (nowMs: number): VoiceNote | null => {
    if (!intake.canWriteDraft()) {
      return null;
    }
    const recordings = intake.getRecordings();
    const sentences = captions.getSentencesAt(nowMs);
    if (sentences.length === 0 && recordings.length === 0) {
      return null;
    }
    return VoiceNotePolicy.withRecordings(
      VoiceNotePolicy.withSentences(baseNote, sentences, nowMs),
      recordings,
    );
  };

  const writeNow = (): boolean => {
    const note = findWritableNote(getElapsedMs());
    const isSaved = note == null || draftRepository.save(accountId, note) !== 'failed';
    setIsUnsaved(!isSaved);
    return isSaved;
  };

  const freeUpAndWrite = (): Promise<boolean> => {
    pauseForStorage();
    // ??=는 React Compiler가 이 파일을 건너뛰게 한다
    if (recoveryRef.current == null) {
      recoveryRef.current = intake
        // 듣던 구간의 파일은 멈춘 뒤에 온다. 받은 다음이라야 그 조각을 지울 수 있다
        .waitUntilSettled()
        .then(() => {
          if (
            intake.canWriteDraft() &&
            VoiceNoteCaptionsPolicy.hasCaptionText(captions.source.getSnapshot())
          ) {
            intake.removeUnsavedRecording();
          }
          return writeNow();
        })
        .finally(() => {
          recoveryRef.current = null;
        });
    }
    return recoveryRef.current;
  };

  const persist: PersistDraft = (timing) => {
    if (timing === 'now') {
      return writeNow() ? Promise.resolve(true) : freeUpAndWrite();
    }
    const nowMs = getElapsedMs();
    draftRepository.scheduleSave(
      accountId,
      baseNote.draftId,
      () => findWritableNote(nowMs),
      () => {
        freeUpAndWrite();
      },
    );
    return Promise.resolve(true);
  };

  return { isUnsaved, persist, saveAgain: writeNow };
}

interface UseNoteSpeechEventsOptions {
  onRecordingStarted: () => void;
  getElapsedMs: () => number;
  captions: VoiceNoteCaptionsView;
  intake: VoiceRecordingIntakeSession;
}

function useNoteSpeechEvents({
  getElapsedMs,
  captions,
  intake,
  onRecordingStarted,
}: UseNoteSpeechEventsOptions) {
  const currentSegmentStartRef = useRef(0);

  useSpeechEvent((event) => {
    match(event)
      .with({ type: 'start' }, () => {
        currentSegmentStartRef.current = getElapsedMs();
      })
      .with({ type: 'recording-started' }, ({ uri }) => {
        intake.segmentStarted(uri, getElapsedMs());
        onRecordingStarted();
      })
      .with({ type: 'result' }, (result) => {
        captions.applyResult(result, currentSegmentStartRef.current);
      })
      .with({ type: 'end' }, () => {
        captions.commitProvisional();
      })
      .with({ type: 'recording-saved' }, ({ uri }) => {
        intake.receive(uri, currentSegmentStartRef.current);
      })
      .with({ type: 'volume' }, { type: 'error' }, { type: 'no-match' }, noop)
      .exhaustive();
  });
}

interface UseFlushDraftWhenStoppedOptions {
  status: VoiceCaptureProgress['status'];
  onStopped: () => void;
}

/** 멈추거나 실패하면 모아 쓰던 초안을 바로 쓴다. 그대로 앱이 꺼져도 듣던 글자가 남는다 */
function useFlushDraftWhenStopped({ status, onStopped }: UseFlushDraftWhenStoppedOptions) {
  const flushDraft = useEffectEvent(onStopped);

  useEffect(() => {
    if (status === 'paused' || status === 'failed') {
      flushDraft();
    }
  }, [status]);
}

interface UseSettleWordlessOptions {
  state: VoiceCaptureProgress;
  intake: VoiceRecordingIntakeSession;
  persist: PersistDraft;
  onSoundKept: () => void;
  onEmpty: () => void;
}

/** 열린 녹음이 들은 글자 없이 끝나면 소리라도 남기고, 소리도 없으면 초안을 지우고 알린다. 닫으며 지운 초안은 알리지 않는다 */
function useSettleWordless({
  state,
  intake,
  persist,
  onSoundKept,
  onEmpty,
}: UseSettleWordlessOptions) {
  const previousStateRef = useRef(state);
  const handOffSound = () => {
    if (intake.canWriteDraft() && intake.getRecordings().length > 0) {
      intake.handOff();
      onSoundKept();
    }
  };
  const settle = async () => {
    await intake.waitUntilSettled();
    if (!intake.canWriteDraft()) {
      return;
    }
    if (intake.getRecordings().length === 0) {
      intake.discard();
      onEmpty();
      return;
    }
    if (await persist('now')) {
      handOffSound();
    }
  };

  // 시작이 성공했는지가 아니라 상태가 열렸다 빈 채로 돌아온 것을 본다. 기능 확인이 실패한 뒤 이어 듣기로 연 녹음도 같은 길로 알린다
  const settleIfEndedEmpty = useEffectEvent(() => {
    const previous = previousStateRef.current;
    previousStateRef.current = state;
    if (VoiceCaptureProgressPolicy.hasEndedEmpty(state, { previous }) && !intake.isDiscarded()) {
      settle();
    }
  });

  useEffect(() => {
    settleIfEndedEmpty();
  }, [state.status]);
  return handOffSound;
}

interface UseStartRecordingOptions {
  accountId: string;
  entry: VoiceNoteEntry;
  /** 이어 듣는 초안이 있으면 그 글자와 시간 뒤로 듣는다 */
  seedNote: VoiceNote | null;
  maxSeconds: number | null;
  begin: VoiceCaptureControls['begin'];
  onNoSpace: () => void;
  /** 확인을 기다리는 사이 화면이 내려갔거나 초안을 지웠다. 묻지도 듣지도 않는다 */
  isAbandoned: () => boolean;
}

function useStartRecording({
  accountId,
  entry,
  seedNote,
  maxSeconds,
  begin,
  onNoSpace,
  isAbandoned,
}: UseStartRecordingOptions): VoiceNoteRecordingControls['start'] {
  const recordingRepository = useVoiceRecordingRepository();
  const offerOnDeviceModel = useOfferOnDeviceModel({ accountId, entry });

  return async ({ startLocale, hintWords }) => {
    if (!recordingRepository.hasSpaceFor(maxSeconds)) {
      onNoSpace();
      return;
    }
    await offerOnDeviceModel(startLocale, { isAbandoned });
    if (isAbandoned()) {
      return;
    }
    await begin({
      locale: startLocale,
      hintWords,
      recordingDirectory: recordingRepository.prepareDirectory(accountId),
      ...(seedNote != null && { seed: VoiceNotePolicy.toCaptureSeed(seedNote) }),
      canOpen: () => !isAbandoned(),
    });
  };
}

interface UseOfferOnDeviceModelOptions {
  accountId: string;
  entry: VoiceNoteEntry;
}

interface OfferOnDeviceModelOptions {
  /** 확인을 기다리는 사이 녹음을 그만뒀다. 그 뒤로는 묻지도 받지도 않는다 */
  isAbandoned: () => boolean;
}

/** Android에 언어 모델이 없으면 한 번만 묻는다. 거절·시스템 창 취소·받을 수 없음이면 다시 묻지 않는다 */
function useOfferOnDeviceModel({ accountId, entry }: UseOfferOnDeviceModelOptions) {
  const speechRecognizer = useSpeechRecognizer();
  // 계정 범위 저장소라 로그아웃 때 지워지고, 읽지 못하면 한 번 더 묻는다
  const storage = useStoredValueStorage(offlineModelDeclinedStoredValue);
  const confirmBottomSheet = useConfirmBottomSheet();
  const toast = useAppToast();
  const telemetry = useVoiceCaptureTelemetry({ entry, mode: 'note' });

  return async (locale: SpeechLocale, { isAbandoned }: OfferOnDeviceModelOptions) => {
    const { canDownloadOnDeviceModel } = await speechRecognizer.getCapabilities('note', locale);
    if (isAbandoned()) {
      return;
    }
    const scope = { accountId, locale };
    if (
      !canDownloadOnDeviceModel ||
      readStoredValue(storage, offlineModelDeclinedStoredValue, scope) != null
    ) {
      return;
    }
    const shouldDownload = await confirmBottomSheet.openAsync({
      title: t('voiceNote:offlineModel.title'),
      description: t('voiceNote:offlineModel.description'),
      confirmLabel: t('voiceNote:offlineModel.confirm'),
      cancelLabel: t('voiceNote:offlineModel.cancel'),
    });
    if (isAbandoned()) {
      return;
    }
    if (!shouldDownload) {
      writeStoredValue(storage, offlineModelDeclinedStoredValue, 'declined', scope);
      telemetry.offlineModelDeclined(locale);
      return;
    }
    const result = await speechRecognizer.requestOfflineModel(locale);
    if (result !== 'downloaded') {
      writeStoredValue(storage, offlineModelDeclinedStoredValue, 'declined', scope);
    }
    telemetry.offlineModelRequested(locale, result);
    // 시스템 창을 기다리는 사이 녹음을 그만뒀으면 다른 화면 위로 안내를 띄우지 않는다. 고른 결과는 위에서 남겼다
    if (result === 'scheduled' && !isAbandoned()) {
      toast.toast(t('voiceNote:offlineModel.scheduled'));
    }
  };
}
