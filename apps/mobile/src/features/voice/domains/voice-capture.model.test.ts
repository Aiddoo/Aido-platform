import { createCaptureState, createTranscript } from '../__tests__/voice.fixtures';
import { VoiceCapturePolicy, createVoiceCaptureState } from './voice-capture.model';

const NOW = 100_000;

describe('VoiceCapturePolicy', () => {
  describe('reduceVoiceCapture', () => {
    it('준비 → 듣기 시작 순서로 진행한다', () => {
      // Given
      const idle = createVoiceCaptureState();

      // When
      const preparing = VoiceCapturePolicy.reduceVoiceCapture(idle, { type: 'prepare' });
      const listening = VoiceCapturePolicy.reduceVoiceCapture(preparing, {
        type: 'start',
        at: NOW,
      });

      // Then
      expect(preparing.status).toBe('preparing');
      expect(listening).toMatchObject({ status: 'listening', listeningSince: NOW });
    });

    it('듣는 중 들어온 결과를 글자에 반영한다', () => {
      // Given
      const listening = createCaptureState({ status: 'listening', listeningSince: NOW });

      // When
      const state = VoiceCapturePolicy.reduceVoiceCapture(listening, {
        type: 'result',
        result: { transcript: '장보기', isFinal: false },
      });

      // Then
      expect(state.transcript.interim).toBe('장보기');
    });

    it('앱을 벗어나면 일시정지하고 지금까지 들은 시간과 글자를 보존한다', () => {
      // Given
      const listening = createCaptureState({
        status: 'listening',
        listeningSince: NOW,
        transcript: createTranscript({ sentences: ['장보기'] }),
      });

      // When
      const state = VoiceCapturePolicy.reduceVoiceCapture(listening, {
        type: 'pause',
        cause: 'app-background',
        at: NOW + 4_000,
      });

      // Then
      expect(state).toMatchObject({
        status: 'paused',
        cause: 'app-background',
        elapsedMs: 4_000,
        pauseCount: 1,
      });
      expect(state.transcript.sentences).toEqual(['장보기']);
    });

    it('여는 사이에 떠나면 멈추고 뒤늦은 시작 신호로 듣지 않는다', () => {
      // Given
      const preparing = createCaptureState({ status: 'preparing', elapsedMs: 2_000 });

      // When
      const paused = VoiceCapturePolicy.reduceVoiceCapture(preparing, {
        type: 'pause',
        cause: 'interrupted',
        at: NOW,
      });
      const afterLateStart = VoiceCapturePolicy.reduceVoiceCapture(paused, {
        type: 'start',
        at: NOW + 100,
      });

      // Then
      expect(paused).toMatchObject({ status: 'paused', cause: 'interrupted', elapsedMs: 2_000 });
      expect(afterLateStart).toBe(paused);
    });

    it('일시정지 중 늦게 도착한 마지막 결과도 받는다', () => {
      // Given
      const paused = createCaptureState({ status: 'paused', cause: 'app-background' });

      // When
      const state = VoiceCapturePolicy.reduceVoiceCapture(paused, {
        type: 'result',
        result: { transcript: '우유', isFinal: true },
      });

      // Then
      expect(state.transcript.sentences).toEqual(['우유']);
    });

    it('이어 듣기를 하면 남은 꼬리를 확정하고 준비 상태로 돌아간다', () => {
      // Given
      const paused = createCaptureState({
        status: 'paused',
        cause: 'interrupted',
        elapsedMs: 4_000,
        transcript: createTranscript({ interim: '우유' }),
      });

      // When
      const state = VoiceCapturePolicy.reduceVoiceCapture(paused, { type: 'resume' });

      // Then
      expect(state).toMatchObject({ status: 'preparing', elapsedMs: 4_000 });
      expect(state.transcript).toEqual({ sentences: ['우유'], interim: '' });
    });

    it('다 말했어요를 누르면 마무리 중이 되고 끝 이벤트에서 들은 글자를 넘길 차례가 된다', () => {
      // Given
      const listening = createCaptureState({
        status: 'listening',
        listeningSince: NOW,
        transcript: createTranscript({ interim: '장보기' }),
      });

      // When
      const finalizing = VoiceCapturePolicy.reduceVoiceCapture(listening, {
        type: 'finish',
        at: NOW + 3_000,
      });
      const captured = VoiceCapturePolicy.reduceVoiceCapture(finalizing, { type: 'end' });

      // Then
      expect(finalizing).toMatchObject({ status: 'finalizing', elapsedMs: 3_000 });
      expect(captured.status).toBe('captured');
      expect(captured.transcript.sentences).toEqual(['장보기']);
    });

    it('말이 없었으면 서버를 부르지 않고 처음으로 돌아간다', () => {
      // Given
      const finalizing = createCaptureState({ status: 'finalizing' });

      // When
      const state = VoiceCapturePolicy.reduceVoiceCapture(finalizing, { type: 'end' });

      // Then
      expect(state.status).toBe('idle');
    });

    it.each(['no-speech', 'speech-timeout', 'aborted'] as const)(
      '%s 오류는 듣기를 그대로 이어 간다',
      (code) => {
        // Given
        const listening = createCaptureState({ status: 'listening', listeningSince: NOW });

        // When
        const state = VoiceCapturePolicy.reduceVoiceCapture(listening, {
          type: 'error',
          code,
          at: NOW + 1_000,
        });

        // Then
        expect(state).toBe(listening);
      },
    );

    it('전화 같은 끼어들기는 일시정지로 두고 글자를 지킨다', () => {
      // Given
      const listening = createCaptureState({
        status: 'listening',
        listeningSince: NOW,
        transcript: createTranscript({ sentences: ['장보기'] }),
      });

      // When
      const state = VoiceCapturePolicy.reduceVoiceCapture(listening, {
        type: 'error',
        code: 'interrupted',
        at: NOW + 2_000,
      });

      // Then
      expect(state).toMatchObject({ status: 'paused', cause: 'interrupted' });
      expect(state.transcript.sentences).toEqual(['장보기']);
    });

    it('복구할 수 없는 오류는 실패로 두되 들은 글자를 확정해 남긴다', () => {
      // Given
      const listening = createCaptureState({
        status: 'listening',
        listeningSince: NOW,
        transcript: createTranscript({ interim: '장보기' }),
      });

      // When
      const state = VoiceCapturePolicy.reduceVoiceCapture(listening, {
        type: 'error',
        code: 'network',
        at: NOW + 2_000,
      });

      // Then
      expect(state).toMatchObject({ status: 'failed', reason: 'network', elapsedMs: 2_000 });
      expect(state.transcript.sentences).toEqual(['장보기']);
    });

    it('앱이 멈춘 뒤 인식기가 client를 주면 실패로 가지 않고 end에서 듣던 글자까지 확정해 넘긴다', () => {
      // Given
      const finalizing = createCaptureState({
        status: 'finalizing',
        transcript: createTranscript({ interim: '내일 아침 8시에 영양제 먹기' }),
      });

      // When
      const afterError = VoiceCapturePolicy.reduceVoiceCapture(finalizing, {
        type: 'error',
        code: 'client',
        at: NOW,
      });
      const afterEnd = VoiceCapturePolicy.reduceVoiceCapture(afterError, { type: 'end' });

      // Then
      expect(afterError.status).toBe('finalizing');
      expect(afterEnd).toMatchObject({
        status: 'captured',
        transcript: { sentences: ['내일 아침 8시에 영양제 먹기'], interim: '' },
      });
    });

    it('앱이 멈춘 적 없이 듣는 중에 오는 client는 실패다', () => {
      // Given
      const listening = createCaptureState({ status: 'listening', listeningSince: NOW });

      // When
      const state = VoiceCapturePolicy.reduceVoiceCapture(listening, {
        type: 'error',
        code: 'client',
        at: NOW,
      });

      // Then
      expect(state).toMatchObject({ status: 'failed', reason: 'client' });
    });

    it.each([
      { reason: 'preparing-timeout', input: { status: 'preparing' } },
      { reason: 'restart-loop', input: { status: 'listening', listeningSince: NOW } },
    ] as const)(
      '인식기가 답하지 않으면($reason) 그 이유로 실패하고 글자를 남긴다',
      ({ reason, input }) => {
        // Given
        const state = createCaptureState({
          ...input,
          transcript: createTranscript({ interim: '장보기' }),
        });

        // When
        const failed = VoiceCapturePolicy.reduceVoiceCapture(state, {
          type: 'unresponsive',
          reason,
          at: NOW,
        });

        // Then
        expect(failed).toMatchObject({
          status: 'failed',
          reason,
          transcript: { sentences: ['장보기'], interim: '' },
        });
        expect(VoiceCapturePolicy.canResume(failed)).toBe(true);
      },
    );

    it('듣기가 끝난 뒤 늦게 온 무응답은 상태를 바꾸지 않는다', () => {
      // Given
      const paused = createCaptureState({ status: 'paused', cause: 'user' });

      // When
      const state = VoiceCapturePolicy.reduceVoiceCapture(paused, {
        type: 'unresponsive',
        reason: 'preparing-timeout',
        at: NOW,
      });

      // Then
      expect(state).toBe(paused);
    });

    it('앱이 구간을 닫으려고 멈춘 뒤 듣는 중이나 준비 중에 오는 client는 실패가 아니다', () => {
      // Given
      const listening = createCaptureState({ status: 'listening', listeningSince: NOW });
      const preparing = createCaptureState({ status: 'preparing' });
      const error = { type: 'error', code: 'client', at: NOW, isStopRequested: true } as const;

      // When
      const states = [
        VoiceCapturePolicy.reduceVoiceCapture(listening, error),
        VoiceCapturePolicy.reduceVoiceCapture(preparing, error),
      ];

      // Then
      expect(states.map(({ status }) => status)).toEqual(['listening', 'preparing']);
    });

    it('들은 쪽이 글자를 가져가거나 그만두면 처음 상태로 돌아가 글자를 비운다', () => {
      // Given
      const captured = createCaptureState({
        status: 'captured',
        transcript: createTranscript({ sentences: ['장보기'] }),
      });

      // When
      const taken = VoiceCapturePolicy.reduceVoiceCapture(captured, { type: 'taken' });
      const cancelled = VoiceCapturePolicy.reduceVoiceCapture(captured, { type: 'cancel' });

      // Then
      expect(taken).toEqual(createVoiceCaptureState());
      expect(cancelled).toEqual(createVoiceCaptureState());
    });

    it('상태에 맞지 않는 이벤트는 무시한다', () => {
      // Given
      const idle = createVoiceCaptureState();

      // When
      const state = VoiceCapturePolicy.reduceVoiceCapture(idle, { type: 'start', at: NOW });

      // Then
      expect(state).toBe(idle);
    });

    it('들은 글자가 있으면 실패 상태에서도 여기까지 넘긴다', () => {
      // Given
      const failed = createCaptureState({
        status: 'failed',
        reason: 'network',
        transcript: createTranscript({ sentences: ['들은 말'] }),
      });

      // When
      const next = VoiceCapturePolicy.reduceVoiceCapture(failed, { type: 'finish', at: 0 });

      // Then
      expect(next.status).toBe('captured');
      expect(VoiceCapturePolicy.canFinish(failed)).toBe(true);
    });

    it('이어 받은 글자와 시간에서 듣기를 시작한다', () => {
      // Given
      const seed = { transcript: createTranscript({ sentences: ['앞 말'] }), elapsedMs: 90_000 };

      // When
      const next = VoiceCapturePolicy.reduceVoiceCapture(createCaptureState({ status: 'idle' }), {
        type: 'prepare',
        seed,
      });

      // Then
      expect(next).toMatchObject({ status: 'preparing', ...seed });
    });

    it('듣는 중에 final 없이 구간이 끝나면 듣던 글자를 확정해 다음 구간이 덮지 못한다', () => {
      // Given
      const state = VoiceCapturePolicy.reduceVoiceCapture(
        VoiceCapturePolicy.reduceVoiceCapture(
          VoiceCapturePolicy.reduceVoiceCapture(createVoiceCaptureState(), {
            type: 'prepare',
          }),
          {
            type: 'start',
            at: 0,
          },
        ),
        { type: 'result', result: { transcript: '앞에서 한 말', isFinal: false } },
      );

      // When
      const ended = VoiceCapturePolicy.reduceVoiceCapture(state, { type: 'end' });
      const next = VoiceCapturePolicy.reduceVoiceCapture(ended, {
        type: 'result',
        result: { transcript: '이어서 한 말', isFinal: false },
      });

      // Then
      expect(ended.status).toBe('listening');
      expect(next.transcript).toEqual({ sentences: ['앞에서 한 말'], interim: '이어서 한 말' });
    });
  });

  describe('shouldRestartSegment', () => {
    it('듣는 중에 인식기가 끝나면 같은 세션을 다시 연다', () => {
      // Given
      const listening = createCaptureState({ status: 'listening', listeningSince: NOW });
      const paused = createCaptureState({ status: 'paused', cause: 'app-background' });

      // When
      const results = [listening, paused].map((state) =>
        VoiceCapturePolicy.shouldRestartSegment(state),
      );

      // Then
      expect(results).toEqual([true, false]);
    });
  });

  describe('canFinish', () => {
    it('글자가 있을 때만 끝낼 수 있다', () => {
      // Given
      const empty = createCaptureState({ status: 'listening', listeningSince: NOW });
      const spoken = createCaptureState({
        status: 'listening',
        listeningSince: NOW,
        transcript: createTranscript({ interim: '장보기' }),
      });

      // When
      const results = [empty, spoken].map((state) => VoiceCapturePolicy.canFinish(state));

      // Then
      expect(results).toEqual([false, true]);
    });
  });

  describe('canResume', () => {
    it('권한·언어 문제로 실패하면 이어 듣기를 권하지 않는다', () => {
      // Given
      const denied = createCaptureState({ status: 'failed', reason: 'not-allowed' });
      const offline = createCaptureState({ status: 'failed', reason: 'network' });

      // When
      const results = [denied, offline].map((state) => VoiceCapturePolicy.canResume(state));

      // Then
      expect(results).toEqual([false, true]);
    });
  });

  describe('isBlockedByPermission', () => {
    it.each([
      ['not-allowed', true],
      ['service-not-allowed', true],
      ['language-not-supported', false],
      ['network', false],
    ] as const)('%s로 실패했으면 %s다', (reason, expected) => {
      // Given
      const failed = createCaptureState({ status: 'failed', reason });

      // When
      const isBlocked = VoiceCapturePolicy.isBlockedByPermission(failed);

      // Then
      expect(isBlocked).toBe(expected);
    });
  });

  describe('isWrappingUp', () => {
    it('듣기를 마무리하거나 글자를 넘기는 동안에만 마무리 중으로 본다', () => {
      // Given
      const states = [
        createCaptureState({ status: 'finalizing' }),
        createCaptureState({ status: 'captured' }),
        createCaptureState({ status: 'paused', cause: 'app-background' }),
      ];

      // When
      const results = states.map((state) => VoiceCapturePolicy.isWrappingUp(state));

      // Then
      expect(results).toEqual([true, true, false]);
    });
  });

  describe('canResumeWithinLimit', () => {
    it('한 번에 들을 수 있는 길이를 다 썼으면 이어 듣기를 권하지 않는다', () => {
      // Given
      const paused = createCaptureState({ status: 'paused', cause: 'limit', elapsedMs: 180_000 });

      // When
      const results = [180_000, 180_001, null].map((limitMs) =>
        VoiceCapturePolicy.canResumeWithinLimit(paused, limitMs),
      );

      // Then
      expect(results).toEqual([false, true, true]);
    });
  });

  describe('shouldAutoFinish', () => {
    it('말이 2.5초 멈추고 글자가 있을 때만 자동으로 마무리한다', () => {
      // Given
      const silenceLimitMs = 2_500;
      const spoken = createCaptureState({
        status: 'listening',
        listeningSince: NOW,
        transcript: createTranscript({ interim: '장보기' }),
      });
      const empty = createCaptureState({ status: 'listening', listeningSince: NOW });

      // When
      const results = [
        VoiceCapturePolicy.shouldAutoFinish(spoken, { silentMs: 2_499, silenceLimitMs }),
        VoiceCapturePolicy.shouldAutoFinish(spoken, { silentMs: 2_500, silenceLimitMs }),
        VoiceCapturePolicy.shouldAutoFinish(empty, { silentMs: 5_000, silenceLimitMs }),
      ];

      // Then
      expect(results).toEqual([false, true, false]);
    });
  });

  describe('isRecognizerFailure', () => {
    const listening = createCaptureState({ status: 'listening', listeningSince: NOW });

    it.each(['audio-capture', 'busy', 'service-not-allowed', 'unknown', 'client'] as const)(
      '듣는 중의 %s는 앱이 고칠 수 없어 실패로 본다',
      (code) => {
        // When
        const isFailure = VoiceCapturePolicy.isRecognizerFailure(listening, {
          code,
          isStopRequested: false,
        });

        // Then
        expect(isFailure).toBe(true);
      },
    );

    it.each(['no-speech', 'aborted', 'network', 'not-allowed'] as const)(
      '%s는 사용자나 환경 때문이라 실패로 남기지 않는다',
      (code) => {
        // When
        const isFailure = VoiceCapturePolicy.isRecognizerFailure(listening, {
          code,
          isStopRequested: false,
        });

        // Then
        expect(isFailure).toBe(false);
      },
    );

    it('앱이 멈춘 구간의 client는 멈춤 응답이라 실패가 아니다', () => {
      // When
      const isFailure = VoiceCapturePolicy.isRecognizerFailure(listening, {
        code: 'client',
        isStopRequested: true,
      });

      // Then
      expect(isFailure).toBe(false);
    });

    it('앱이 멈춘 뒤 오는 client만 정상 종료로 본다', () => {
      // Given
      const listening = createCaptureState({ status: 'listening', listeningSince: NOW });
      const paused = createCaptureState({ status: 'paused', cause: 'user' });

      // When
      const results = [
        VoiceCapturePolicy.isRecognizerFailure(listening, {
          code: 'client',
          isStopRequested: true,
        }),
        VoiceCapturePolicy.isRecognizerFailure(paused, { code: 'client', isStopRequested: false }),
        VoiceCapturePolicy.isRecognizerFailure(listening, {
          code: 'client',
          isStopRequested: false,
        }),
        VoiceCapturePolicy.isRecognizerFailure(listening, {
          code: 'audio-capture',
          isStopRequested: true,
        }),
      ];

      // Then
      expect(results).toEqual([false, false, true, true]);
    });
  });

  describe('getRemainingCaptureMs', () => {
    it('앞서 들은 시간과 지금 구간을 뺀 만큼 남는다', () => {
      // Given
      const state = createCaptureState({
        status: 'listening',
        listeningSince: NOW,
        elapsedMs: 4_000,
      });

      // When
      const remainingMs = VoiceCapturePolicy.getRemainingCaptureMs(state, {
        maxSeconds: 10,
        now: NOW + 1_000,
      });

      // Then
      expect(remainingMs).toBe(5_000);
    });

    it('한도를 딱 채웠으면 남은 시간은 0이다', () => {
      // Given
      const state = createCaptureState({ status: 'listening', listeningSince: NOW });

      // When
      const remainingMs = VoiceCapturePolicy.getRemainingCaptureMs(state, {
        maxSeconds: 10,
        now: NOW + 10_000,
      });

      // Then
      expect(remainingMs).toBe(0);
    });

    it('한도를 넘겼으면 0이다', () => {
      // Given
      const state = createCaptureState({ status: 'paused', cause: 'limit', elapsedMs: 12_000 });

      // When
      const remainingMs = VoiceCapturePolicy.getRemainingCaptureMs(state, {
        maxSeconds: 10,
        now: NOW,
      });

      // Then
      expect(remainingMs).toBe(0);
    });
  });

  describe('findProblem', () => {
    it.each([
      ['not-allowed', 'permission-off'],
      ['service-not-allowed', 'recognizer-missing'],
      ['language-not-supported', 'language-missing'],
      ['network', 'offline'],
      ['audio-capture', null],
      ['preparing-timeout', null],
    ] as const)('%s로 실패하면 알릴 까닭은 %s다', (reason, expected) => {
      // Given
      const failed = createCaptureState({ status: 'failed', reason });

      // When
      const problem = VoiceCapturePolicy.findProblem(failed);

      // Then
      expect(problem).toBe(expected);
    });

    it('실패하지 않았으면 알릴 까닭이 없다', () => {
      // Given
      const captured = createCaptureState({ status: 'captured' });

      // When
      const problem = VoiceCapturePolicy.findProblem(captured);

      // Then
      expect(problem).toBeNull();
    });
  });

  describe('getElapsedMs', () => {
    it('듣는 중이면 앞서 들은 시간에 이번 구간에 지난 시간을 더한다', () => {
      // Given
      const state = createCaptureState({
        status: 'listening',
        elapsedMs: 3_000,
        listeningSince: NOW - 2_500,
      });

      // When
      const elapsedMs = VoiceCapturePolicy.getElapsedMs(state, NOW);

      // Then
      // 3,000 + (100,000 - 97,500) = 5,500
      expect(elapsedMs).toBe(5_500);
    });

    it('듣기 시작한 순간이면 앞서 들은 시간만이다', () => {
      // Given
      const state = createCaptureState({
        status: 'listening',
        elapsedMs: 3_000,
        listeningSince: NOW,
      });

      // When
      const elapsedMs = VoiceCapturePolicy.getElapsedMs(state, NOW);

      // Then
      expect(elapsedMs).toBe(3_000);
    });

    it('기기 시계가 시작보다 앞서도 시간을 빼지 않는다', () => {
      // Given
      const state = createCaptureState({
        status: 'listening',
        elapsedMs: 3_000,
        listeningSince: NOW + 1_000,
      });

      // When
      const elapsedMs = VoiceCapturePolicy.getElapsedMs(state, NOW);

      // Then
      // 3,000 + max(0, -1,000) = 3,000
      expect(elapsedMs).toBe(3_000);
    });

    it('멈춘 상태는 시간이 흘러도 저장한 시간 그대로다', () => {
      // Given
      const state = createCaptureState({ status: 'paused', cause: 'user', elapsedMs: 7_000 });

      // When
      const elapsedMs = VoiceCapturePolicy.getElapsedMs(state, NOW + 60_000);

      // Then
      expect(elapsedMs).toBe(7_000);
    });
  });

  describe('세션이 상태로 정하는 판단', () => {
    const STATES = [
      { status: 'idle' },
      { status: 'preparing' },
      { status: 'listening', listeningSince: NOW },
      { status: 'paused', cause: 'user' },
      { status: 'finalizing' },
      { status: 'captured' },
      { status: 'failed', reason: 'client' },
    ] as const;

    describe('canBegin', () => {
      it('처음 상태에서만 새로 듣기 시작한다', () => {
        // When
        const startable = STATES.filter((input) =>
          VoiceCapturePolicy.canBegin(createCaptureState(input)),
        );

        // Then
        expect(startable.map(({ status }) => status)).toEqual(['idle']);
      });
    });

    describe('isAwaitingStart', () => {
      it('준비 중일 때만 인식기의 시작을 기다린다', () => {
        // When
        const awaiting = STATES.filter((input) =>
          VoiceCapturePolicy.isAwaitingStart(createCaptureState(input)),
        );

        // Then
        expect(awaiting.map(({ status }) => status)).toEqual(['preparing']);
      });
    });

    describe('shouldReportCancel', () => {
      it('듣기를 연 뒤의 취소만 결과로 남기고 처음 상태와 다 들은 뒤의 취소는 남기지 않는다', () => {
        // When
        const reported = STATES.filter((input) =>
          VoiceCapturePolicy.shouldReportCancel(createCaptureState(input)),
        );

        // Then
        expect(reported.map(({ status }) => status)).toEqual([
          'preparing',
          'listening',
          'paused',
          'finalizing',
          'failed',
        ]);
      });
    });

    describe('findSegmentEndAction', () => {
      it.each([
        { input: { status: 'preparing' }, isStartDeferred: true, expected: 'start-deferred' },
        {
          input: { status: 'listening', listeningSince: NOW },
          isStartDeferred: false,
          expected: 'restart-segment',
        },
        { input: { status: 'finalizing' }, isStartDeferred: false, expected: 'finalize' },
        { input: { status: 'preparing' }, isStartDeferred: false, expected: null },
        { input: { status: 'paused', cause: 'user' }, isStartDeferred: false, expected: null },
      ] as const)(
        '$input.status 상태에서 구간이 끝나면(미룬 시작 $isStartDeferred) $expected다',
        ({ input, isStartDeferred, expected }) => {
          // Given
          const state = createCaptureState(input);

          // When
          const action = VoiceCapturePolicy.findSegmentEndAction(state, isStartDeferred);

          // Then
          expect(action).toBe(expected);
        },
      );
    });

    describe('hasEndedEmpty', () => {
      it.each([
        { from: { status: 'finalizing' }, to: { status: 'idle' }, expected: true },
        { from: { status: 'preparing' }, to: { status: 'idle' }, expected: true },
        { from: { status: 'failed', reason: 'unknown' }, to: { status: 'idle' }, expected: true },
        { from: { status: 'idle' }, to: { status: 'idle' }, expected: false },
        { from: { status: 'captured' }, to: { status: 'idle' }, expected: false },
        { from: { status: 'finalizing' }, to: { status: 'captured' }, expected: false },
      ] as const)(
        '$from.status에서 $to.status가 되면 들은 글자 없이 끝났는지는 $expected다',
        ({ from, to, expected }) => {
          // Given
          const previous = createCaptureState(from);
          const state = createCaptureState(to);

          // When
          const result = VoiceCapturePolicy.hasEndedEmpty(state, { previous });

          // Then
          expect(result).toBe(expected);
        },
      );
    });
  });
});
