import type { VoiceCaptureState } from '../domains/voice-capture.model';
import { createVoiceTranscript } from '../domains/voice-transcript.model';
import { getRecorderStep } from './recorder-step.view-model';

const LIMIT_MS = 180_000;
const HEARD = createVoiceTranscript({ sentences: ['첫 문장.'] });
const NOTHING = createVoiceTranscript();

const createPaused = (
  overrides: Partial<Extract<VoiceCaptureState, { status: 'paused' }>> = {},
): VoiceCaptureState => ({
  status: 'paused',
  cause: 'user',
  transcript: HEARD,
  elapsedMs: 10_000,
  pauseCount: 1,
  ...overrides,
});

describe('getRecorderStep', () => {
  it('듣는 동안에만 버튼을 누를 수 있다', () => {
    // Given
    const base = { transcript: HEARD, elapsedMs: 0, pauseCount: 0 };

    // When
    const steps = [
      getRecorderStep(
        { ...base, status: 'listening', listeningSince: 0 },
        { limitMs: LIMIT_MS, hasContent: false, isUnsaved: false },
      ),
      getRecorderStep(
        { ...base, status: 'preparing' },
        { limitMs: LIMIT_MS, hasContent: false, isUnsaved: false },
      ),
    ];

    // Then
    expect(steps).toEqual([
      { type: 'listening', canPress: true },
      { type: 'listening', canPress: false },
    ]);
  });

  it.each([
    ['사람이 멈췄다', createPaused(), { type: 'paused', cause: 'user', hasHeard: true }],
    [
      '들은 말 없이 전화가 왔다',
      createPaused({ cause: 'interrupted', transcript: NOTHING }),
      { type: 'paused', cause: 'interrupted', hasHeard: false },
    ],
    [
      '한도에 닿았다',
      createPaused({ cause: 'limit', elapsedMs: LIMIT_MS }),
      { type: 'limit', hasHeard: true },
    ],
    [
      '한도에 닿은 뒤 구독해 시간이 늘었다',
      createPaused({ cause: 'limit', elapsedMs: LIMIT_MS - 1 }),
      { type: 'paused', cause: 'limit', hasHeard: true },
    ],
    [
      '다른 까닭으로 멈췄지만 남은 시간이 없다',
      createPaused({ elapsedMs: LIMIT_MS }),
      { type: 'limit', hasHeard: true },
    ],
    [
      '저장 공간이 찼지만 글자는 저장했다',
      createPaused({ cause: 'storage-full' }),
      { type: 'storage-full', isSaved: true },
    ],
  ])('%s', (_name, state, expected) => {
    // When
    const step = getRecorderStep(state, { limitMs: LIMIT_MS, hasContent: false, isUnsaved: false });

    // Then
    expect(step).toEqual(expected);
  });

  it.each<[string, VoiceCaptureState]>([
    ['한도에 닿아 멈췄다', createPaused({ cause: 'limit', elapsedMs: LIMIT_MS })],
    [
      '끝내고 넘기다 막혔다',
      { status: 'captured', transcript: HEARD, elapsedMs: 10_000, pauseCount: 0 },
    ],
  ])('글자를 저장하지 못했으면 그것부터 알린다: %s', (_name, state) => {
    // When
    const step = getRecorderStep(state, { limitMs: LIMIT_MS, hasContent: false, isUnsaved: true });

    // Then
    expect(step).toEqual({ type: 'storage-full', isSaved: false });
  });
});
