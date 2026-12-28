import { createTranscript } from '../__tests__/voice.fixtures';
import { createVoiceCaptureStore } from './voice-capture.store';

describe('createVoiceCaptureStore', () => {
  it('듣는 동안 진행 상태는 유지하고 멈춘 뒤에 도착한 마지막 글자는 반영한다', () => {
    // Given
    const store = createVoiceCaptureStore();
    store.dispatch({ type: 'prepare' });
    store.dispatch({ type: 'start', at: 1_000 });
    const listening = store.getProgress();

    // When
    store.dispatch({ type: 'result', result: { transcript: '내일', isFinal: false } });
    const interim = store.getProgress();
    const snapshot = store.getSnapshot();
    store.dispatch({ type: 'pause', cause: 'user', at: 2_000 });
    store.dispatch({ type: 'result', result: { transcript: '내일 장보기', isFinal: true } });
    const paused = store.getProgress();

    // Then
    expect(interim).toBe(listening);
    expect(snapshot.transcript).toEqual(createTranscript({ interim: '내일' }));
    expect(paused).toMatchObject({
      status: 'paused',
      elapsedMs: 1_000,
      transcript: createTranscript({ sentences: ['내일 장보기'] }),
    });
  });
});
