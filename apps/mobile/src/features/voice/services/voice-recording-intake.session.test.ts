import { createSignOutEpoch } from '@src/core/session/sign-out-epoch';
import {
  createAppLoggerStub,
  createLocalFileSystemFake,
  createSpeechRecognizerStub,
  createTestDi,
  createVoiceNoteStorageFake,
} from '@src/testing/core';
import { setupFakeTimersPerTest } from '@src/testing/timers';

import { createSpokenVoiceNote } from '../__tests__/voice-note.fixtures';
import { VOICE_LOG_EVENT } from '../constants/voice-log-events';
import type { VoiceNoteRecording } from '../domains/voice-note.model';
import { VoiceRecordingIntakeSession } from './voice-recording-intake.session';

const ACCOUNT_ID = 'user-1';
const DRAFT_ID = 'draft-1';
const DIRECTORY = ['voice-notes', ACCOUNT_ID];

function createIntake(initialRecordings: readonly VoiceNoteRecording[] = []) {
  const files = createLocalFileSystemFake();
  const di = createTestDi({ ports: createVoiceNoteStorageFake(files).ports });
  const onRecordingSaved = jest.fn();
  const signOutEpoch = createSignOutEpoch();
  const intake = new VoiceRecordingIntakeSession({
    accountId: ACCOUNT_ID,
    draftId: DRAFT_ID,
    initialRecordings,
    draftRepository: di.voiceNoteDraftRepository,
    recordingRepository: di.voiceRecordingRepository,
    discard: di.voiceNoteStorageService.discard,
    signOutEpoch,
    onRecordingSaved,
  });
  return { files, di, intake, onRecordingSaved, signOutEpoch };
}

describe('VoiceRecordingIntakeSession', () => {
  setupFakeTimersPerTest();

  it('복구와 끝내기가 한 파일을 기다리면 도착 즉시 둘 다 같은 녹음을 읽는다', async () => {
    // Given
    const { files, intake } = createIntake();
    const uri = files.addFile(DIRECTORY, 'last.wav');
    intake.segmentStarted(uri, 0);
    const recovery = intake.waitUntilSettled();
    const finish = intake.waitUntilSettled();

    // When
    intake.receive(uri, 0);
    await Promise.all([recovery, finish]);

    // Then
    expect(intake.getRecordings()).toEqual([{ fileName: 'draft-1-0.wav', startMs: 0 }]);
  });

  it('기다릴 파일이 없으면 바로 끝난다', async () => {
    // Given
    const { intake } = createIntake();

    // When
    const settled = intake.waitUntilSettled();

    // Then
    await expect(settled).resolves.toBeUndefined();
  });

  it('이어 녹음하면 앞 조각을 덮지 않고 그 뒤 번호로 더해 순서대로 남긴다', async () => {
    // Given
    const { files, intake } = createIntake([
      { fileName: 'draft-1-0.wav', startMs: 0 },
      { fileName: 'draft-1-1.wav', startMs: 60_000 },
    ]);
    files.addFile(DIRECTORY, 'draft-1-0.wav', { sizeBytes: 100 });
    files.addFile(DIRECTORY, 'draft-1-1.wav', { sizeBytes: 200 });
    const uri = files.addFile(DIRECTORY, 'new.wav', { sizeBytes: 300 });
    intake.segmentStarted(uri, 90_000);

    // When
    intake.receive(uri, 0);
    await intake.waitUntilSettled();

    // Then
    expect(intake.getRecordings()).toEqual([
      { fileName: 'draft-1-0.wav', startMs: 0 },
      { fileName: 'draft-1-1.wav', startMs: 60_000 },
      { fileName: 'draft-1-2.wav', startMs: 90_000 },
    ]);
    expect(files.listFiles(DIRECTORY).map(({ sizeBytes }) => sizeBytes)).toEqual([100, 200, 300]);
  });

  it('저장 공간을 비울 때 이어서 녹음하기 전부터 있던 조각은 보존한다', () => {
    // Given
    const { files, intake } = createIntake([
      { fileName: 'draft-1-0.wav', startMs: 0 },
      { fileName: 'draft-1-1.wav', startMs: 60_000 },
    ]);
    files.addFile(DIRECTORY, 'draft-1-0.wav');
    files.addFile(DIRECTORY, 'draft-1-1.wav');

    // When
    intake.removeUnsavedRecording();

    // Then
    expect(intake.getRecordings()).toHaveLength(2);
    expect(files.listFiles(DIRECTORY)).toHaveLength(2);
  });

  it('파일이 오지 않으면 3초만 기다린다', async () => {
    // Given
    const { intake } = createIntake();
    intake.segmentStarted('file:///documents/voice-notes/user-1/a.wav', 0);
    const onSettled = jest.fn();

    // When
    intake.waitUntilSettled().then(onSettled, onSettled);
    await jest.advanceTimersByTimeAsync(2_900);

    // Then
    expect(onSettled).not.toHaveBeenCalled();

    // When
    await jest.advanceTimersByTimeAsync(200);

    // Then
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('파일이 뒤바뀌어 와도 구간 시작 시각 순서로 저장하고 옮길 때마다 알린다', async () => {
    // Given
    const { files, intake, onRecordingSaved } = createIntake();
    const first = files.addFile(DIRECTORY, 'a.wav');
    const second = files.addFile(DIRECTORY, 'b.wav');
    intake.segmentStarted(first, 0);
    intake.segmentStarted(second, 5_000);

    // When
    intake.receive(second, 0);
    intake.receive(first, 0);
    await intake.waitUntilSettled();

    // Then
    expect(intake.getRecordings().map(({ startMs }) => startMs)).toEqual([0, 5_000]);
    expect(onRecordingSaved).toHaveBeenCalledTimes(2);
  });

  it('넘긴 뒤에 온 파일은 저장된 초안에 더한다', async () => {
    // Given
    const { files, di, intake } = createIntake();
    const uri = files.addFile(DIRECTORY, 'a.wav');
    intake.segmentStarted(uri, 0);
    di.voiceNoteDraftRepository.save(
      ACCOUNT_ID,
      createSpokenVoiceNote({ draftId: DRAFT_ID, recordings: [] }),
    );
    intake.handOff();

    // When
    intake.receive(uri, 0);
    await intake.waitUntilSettled();

    // Then
    expect(di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID)?.recordings).toHaveLength(1);
  });

  it('지운 뒤에 온 파일은 옮기지 않고 바로 지운다', () => {
    // Given
    const { files, intake } = createIntake();
    const uri = files.addFile(DIRECTORY, 'a.wav');
    intake.segmentStarted(uri, 0);
    intake.discard();

    // When
    intake.receive(uri, 0);

    // Then
    expect(files.hasFile(DIRECTORY, 'a.wav')).toBe(false);
  });

  it('넘긴 뒤 툴바에서 메모를 지웠으면 늦게 온 파일도 기기에 남기지 않는다', async () => {
    // Given
    const { files, di, intake } = createIntake();
    const uri = files.addFile(DIRECTORY, 'a.wav');
    intake.segmentStarted(uri, 0);
    di.voiceNoteDraftRepository.save(
      ACCOUNT_ID,
      createSpokenVoiceNote({ draftId: DRAFT_ID, recordings: [] }),
    );
    intake.handOff();
    di.voiceNoteStorageService.discard(ACCOUNT_ID, DRAFT_ID);

    // When
    intake.receive(uri, 0);
    await intake.waitUntilSettled();

    // Then
    expect(files.listFiles(DIRECTORY)).toEqual([]);
  });

  it('늦은 파일은 자기 파일만 받고 다 받으면 구독을 푼다', async () => {
    // Given
    const { files, intake } = createIntake();
    const uri = files.addFile(DIRECTORY, 'a.wav');
    const otherUri = files.addFile(DIRECTORY, 'other.wav');
    const speechRecognizer = createSpeechRecognizerStub();
    intake.segmentStarted(uri, 0);
    intake.listenForLate((listener) => speechRecognizer.subscribe(listener));

    // When
    speechRecognizer.emit({ type: 'recording-saved', uri: otherUri });

    // Then
    expect(files.hasFile(DIRECTORY, 'other.wav')).toBe(true);
    expect(speechRecognizer.getListenerCount()).toBe(1);

    // When
    speechRecognizer.emit({ type: 'recording-saved', uri });
    await intake.waitUntilSettled();

    // Then
    expect(intake.getRecordings()).toHaveLength(1);
    expect(speechRecognizer.getListenerCount()).toBe(0);
  });

  it('늦은 파일이 끝내 오지 않으면 30초 뒤 구독을 푼다', () => {
    // Given
    const { intake } = createIntake();
    const speechRecognizer = createSpeechRecognizerStub();
    intake.segmentStarted('file:///documents/voice-notes/user-1/a.wav', 0);
    intake.listenForLate((listener) => speechRecognizer.subscribe(listener));

    // When
    jest.advanceTimersByTime(30_000);

    // Then
    expect(speechRecognizer.getListenerCount()).toBe(0);
  });

  it('늦은 파일 듣기를 다시 걸면 앞의 구독을 풀어 하나만 남긴다', () => {
    // Given
    const { intake } = createIntake();
    const speechRecognizer = createSpeechRecognizerStub();
    intake.segmentStarted('file:///documents/voice-notes/user-1/a.wav', 0);

    // When
    intake.listenForLate((listener) => speechRecognizer.subscribe(listener));
    intake.listenForLate((listener) => speechRecognizer.subscribe(listener));

    // Then
    expect(speechRecognizer.getListenerCount()).toBe(1);

    // When
    jest.advanceTimersByTime(30_000);

    // Then
    expect(speechRecognizer.getListenerCount()).toBe(0);
  });

  it('기다릴 파일이 없으면 늦은 파일을 듣지 않는다', () => {
    // Given
    const { intake } = createIntake();
    const speechRecognizer = createSpeechRecognizerStub();

    // When
    intake.listenForLate((listener) => speechRecognizer.subscribe(listener));

    // Then
    expect(speechRecognizer.getListenerCount()).toBe(0);
  });

  it('로그아웃하면 늦은 파일 듣기를 멈추고, 그 뒤 온 파일은 이전 계정 초안·녹음으로 옮기지 않고 지운다', async () => {
    // Given
    const { files, intake, signOutEpoch, onRecordingSaved } = createIntake();
    const uri = files.addFile(DIRECTORY, 'a.wav');
    const speechRecognizer = createSpeechRecognizerStub();
    intake.segmentStarted(uri, 0);
    intake.listenForLate((listener) => speechRecognizer.subscribe(listener));

    // When
    signOutEpoch.advance();

    // Then
    expect(speechRecognizer.getListenerCount()).toBe(0);
    expect(intake.canWriteDraft()).toBe(false);

    // When
    intake.receive(uri, 0);
    await intake.waitUntilSettled();

    // Then
    expect(files.hasFile(DIRECTORY, 'a.wav')).toBe(false);
    expect(intake.getRecordings()).toEqual([]);
    expect(onRecordingSaved).not.toHaveBeenCalled();
  });

  it('끝내면 늦은 파일 구독과 기다림 타이머를 지우고 여러 번 불러도 같다', async () => {
    // Given
    const { intake } = createIntake();
    const speechRecognizer = createSpeechRecognizerStub();
    intake.segmentStarted('file:///documents/voice-notes/user-1/a.wav', 0);
    intake.listenForLate((listener) => speechRecognizer.subscribe(listener));
    const settled = intake.waitUntilSettled();

    // When
    intake.dispose();
    intake.dispose();

    // Then
    await expect(settled).resolves.toBeUndefined();
    expect(speechRecognizer.getListenerCount()).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('끝낸 뒤에도 화면이 다시 받은 파일은 전과 같이 옮겨 저장한다', async () => {
    // Given
    const { files, intake, onRecordingSaved } = createIntake();
    const uri = files.addFile(DIRECTORY, 'a.wav');
    intake.segmentStarted(uri, 0);
    intake.dispose();

    // When
    intake.receive(uri, 0);
    await intake.waitUntilSettled();

    // Then
    expect(intake.getRecordings()).toHaveLength(1);
    expect(onRecordingSaved).toHaveBeenCalledTimes(1);
  });

  it('끝낸 뒤라도 지운 초안의 파일은 전과 같이 옮기지 않고 지운다', async () => {
    // Given
    const { files, intake, onRecordingSaved } = createIntake();
    const uri = files.addFile(DIRECTORY, 'a.wav');
    intake.segmentStarted(uri, 0);
    intake.dispose();
    intake.discard();

    // When
    intake.receive(uri, 0);
    await intake.waitUntilSettled();

    // Then
    expect(files.hasFile(DIRECTORY, 'a.wav')).toBe(false);
    expect(intake.getRecordings()).toEqual([]);
    expect(onRecordingSaved).not.toHaveBeenCalled();
  });

  describe('화면이 인식기를 다시 듣기 시작하면', () => {
    it('같은 인식기에 걸어 둔 늦은 파일 듣기를 거둬 화면이 넘긴 파일을 한 번만 옮긴다', async () => {
      // Given
      const { files, intake, onRecordingSaved } = createIntake();
      const speechRecognizer = createSpeechRecognizerStub();
      const uri = files.addFile(DIRECTORY, 'a.wav');
      intake.segmentStarted(uri, 0);
      intake.listenForLate(speechRecognizer.subscribe);

      // When
      intake.reclaim(speechRecognizer.subscribe);
      speechRecognizer.emit({ type: 'recording-saved', uri });
      intake.receive(uri, 0);
      await intake.waitUntilSettled();

      // Then
      expect(speechRecognizer.getListenerCount()).toBe(0);
      expect(jest.getTimerCount()).toBe(0);
      expect(intake.getRecordings()).toHaveLength(1);
      expect(onRecordingSaved).toHaveBeenCalledTimes(1);
    });

    it('인식기가 바뀌었으면 옛 인식기의 늦은 파일 듣기를 그대로 둬 그 파일을 잃지 않는다', async () => {
      // Given
      const { files, intake } = createIntake();
      const previousRecognizer = createSpeechRecognizerStub();
      const nextRecognizer = createSpeechRecognizerStub();
      const uri = files.addFile(DIRECTORY, 'a.wav');
      intake.segmentStarted(uri, 0);
      intake.listenForLate(previousRecognizer.subscribe);

      // When
      intake.reclaim(nextRecognizer.subscribe);
      previousRecognizer.emit({ type: 'recording-saved', uri });
      await intake.waitUntilSettled();

      // Then
      expect(intake.getRecordings()).toHaveLength(1);
      expect(previousRecognizer.getListenerCount()).toBe(0);
    });
  });

  describe('앞 녹음이 시작을 기억한 파일을 새 녹음 화면이 먼저 받으면', () => {
    const NEXT_DRAFT_ID = 'draft-2';

    /** 같은 기기 저장소를 쓰는 앞 녹음과 새 녹음. 새 녹음 화면의 구독이 앞 녹음의 늦은 파일 듣기보다 먼저 걸려 있다 */
    function createOverlappingIntakes() {
      const files = createLocalFileSystemFake();
      const di = createTestDi({ ports: createVoiceNoteStorageFake(files).ports });
      const speechRecognizer = createSpeechRecognizerStub();
      const createDraftIntake = (draftId: string) =>
        new VoiceRecordingIntakeSession({
          accountId: ACCOUNT_ID,
          draftId,
          initialRecordings: [],
          draftRepository: di.voiceNoteDraftRepository,
          recordingRepository: di.voiceRecordingRepository,
          discard: di.voiceNoteStorageService.discard,
          signOutEpoch: createSignOutEpoch(),
          onRecordingSaved: jest.fn(),
        });
      const previous = createDraftIntake(DRAFT_ID);
      const next = createDraftIntake(NEXT_DRAFT_ID);
      const uri = files.addFile(DIRECTORY, 'a.wav');
      previous.segmentStarted(uri, 0);
      speechRecognizer.subscribe((event) => {
        if (event.type === 'recording-saved') {
          next.receive(event.uri, 0);
        }
      });
      previous.listenForLate(speechRecognizer.subscribe);
      return { files, speechRecognizer, previous, next, uri };
    }

    it('새 녹음으로 옮기지 않고 앞 초안의 조각으로만 남긴다', async () => {
      // Given
      const { files, speechRecognizer, previous, next, uri } = createOverlappingIntakes();

      // When
      speechRecognizer.emit({ type: 'recording-saved', uri });
      await previous.waitUntilSettled();
      await next.waitUntilSettled();

      // Then
      expect(previous.getRecordings()).toHaveLength(1);
      expect(next.getRecordings()).toEqual([]);
      expect(files.hasFile(DIRECTORY, `${DRAFT_ID}-0.wav`)).toBe(true);
      expect(files.hasFile(DIRECTORY, `${NEXT_DRAFT_ID}-0.wav`)).toBe(false);
    });

    it('새 녹음의 초안을 지웠어도 앞 녹음의 파일은 지우지 않는다', async () => {
      // Given
      const { files, speechRecognizer, previous, next, uri } = createOverlappingIntakes();
      next.discard();

      // When
      speechRecognizer.emit({ type: 'recording-saved', uri });
      await previous.waitUntilSettled();

      // Then
      expect(previous.getRecordings()).toHaveLength(1);
      expect(files.hasFile(DIRECTORY, `${DRAFT_ID}-0.wav`)).toBe(true);
    });

    it('새 녹음도 그 파일의 시작을 기억했으면 받지 않더라도 기다리던 끝내기를 바로 풀어 준다', async () => {
      // Given
      const { speechRecognizer, next, uri } = createOverlappingIntakes();
      next.segmentStarted(uri, 0);
      const onSettled = jest.fn();
      next.waitUntilSettled().then(onSettled, onSettled);

      // When
      speechRecognizer.emit({ type: 'recording-saved', uri });
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(onSettled).toHaveBeenCalledTimes(1);
      expect(next.getRecordings()).toEqual([]);
    });

    it('앞 녹음이 기다리기를 그만둔 뒤에는 새 녹음이 받아 파일을 남긴다', async () => {
      // Given
      const { files, speechRecognizer, previous, next, uri } = createOverlappingIntakes();
      jest.advanceTimersByTime(30_000);

      // When
      speechRecognizer.emit({ type: 'recording-saved', uri });
      await next.waitUntilSettled();

      // Then
      expect(previous.getRecordings()).toEqual([]);
      expect(next.getRecordings()).toHaveLength(1);
      expect(files.hasFile(DIRECTORY, `${NEXT_DRAFT_ID}-0.wav`)).toBe(true);
    });
  });

  it('앞 녹음이 먼저 받아 옮기는 파일을 새 녹음 화면이 뒤이어 받으면 옮기려 하지 않고 건너뜀 기록도 남기지 않는다', async () => {
    // Given
    const files = createLocalFileSystemFake();
    const logger = createAppLoggerStub();
    const di = createTestDi({ ports: { ...createVoiceNoteStorageFake(files).ports, logger } });
    const speechRecognizer = createSpeechRecognizerStub();
    const createDraftIntake = (draftId: string) =>
      new VoiceRecordingIntakeSession({
        accountId: ACCOUNT_ID,
        draftId,
        initialRecordings: [],
        draftRepository: di.voiceNoteDraftRepository,
        recordingRepository: di.voiceRecordingRepository,
        discard: di.voiceNoteStorageService.discard,
        signOutEpoch: createSignOutEpoch(),
        onRecordingSaved: jest.fn(),
      });
    const previous = createDraftIntake(DRAFT_ID);
    const next = createDraftIntake('draft-2');
    const uri = files.addFile(DIRECTORY, 'a.wav');
    previous.segmentStarted(uri, 0);
    previous.listenForLate(speechRecognizer.subscribe);
    speechRecognizer.subscribe((event) => {
      if (event.type === 'recording-saved') {
        next.receive(event.uri, 0);
      }
    });

    // When
    speechRecognizer.emit({ type: 'recording-saved', uri });
    await previous.waitUntilSettled();
    await next.waitUntilSettled();

    // Then
    expect(previous.getRecordings()).toHaveLength(1);
    expect(next.getRecordings()).toEqual([]);
    expect(logger.info).not.toHaveBeenCalledWith(VOICE_LOG_EVENT.RECORDING_SHARED_SOURCE_SKIPPED);
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
