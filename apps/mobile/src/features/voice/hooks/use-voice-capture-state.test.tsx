import { Text } from '@src/shared/ui';
import { renderScreen } from '@src/testing/render';
import { act, screen } from '@testing-library/react-native';

import { createCaptureState } from '../__tests__/voice.fixtures';
import { VoiceTranscriptPolicy } from '../domains/voice-transcript.model';
import { createVoiceCaptureStore, type VoiceCaptureStore } from '../stores/voice-capture.store';
import { useVoiceCaptureState } from './use-voice-capture-state';

interface ReaderProps {
  store: VoiceCaptureStore;
  onRender: () => void;
}

function StatusReader({ store, onRender }: ReaderProps) {
  const status = useVoiceCaptureState(store, (state) => state.status);
  onRender();

  return <Text testID="status">{status}</Text>;
}

function TranscriptReader({ store, onRender }: ReaderProps) {
  const transcript = useVoiceCaptureState(store, (state) => state.transcript);
  onRender();

  return <Text testID="transcript">{VoiceTranscriptPolicy.getTranscriptText(transcript)}</Text>;
}

describe('useVoiceCaptureState', () => {
  it('조각 글자가 와도 상태만 읽는 쪽은 다시 그리지 않고, 같은 글자가 다시 오면 글자를 읽는 쪽도 그리지 않는다', async () => {
    // Given
    const store = createVoiceCaptureStore(
      createCaptureState({ status: 'listening', listeningSince: 0 }),
    );
    const onStatusRender = jest.fn();
    const onTranscriptRender = jest.fn();
    await renderScreen(
      <>
        <StatusReader store={store} onRender={onStatusRender} />
        <TranscriptReader store={store} onRender={onTranscriptRender} />
      </>,
    );
    onStatusRender.mockClear();
    onTranscriptRender.mockClear();

    // When
    for (const transcript of ['내일', '내일 장', '내일 장보기', '내일 장보기']) {
      await act(async () =>
        store.dispatch({ type: 'result', result: { transcript, isFinal: false } }),
      );
    }

    // Then
    expect(screen.getByTestId('transcript')).toHaveTextContent('내일 장보기');
    expect(onTranscriptRender).toHaveBeenCalledTimes(3);
    expect(onStatusRender).not.toHaveBeenCalled();

    // When
    await act(async () => store.dispatch({ type: 'pause', cause: 'user', at: 1_000 }));

    // Then
    expect(screen.getByTestId('status')).toHaveTextContent('paused');
    expect(onStatusRender).toHaveBeenCalledTimes(1);
    expect(onTranscriptRender).toHaveBeenCalledTimes(3);
  });
});
