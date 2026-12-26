import '@src/shared/i18n/init';
import { Text } from '@src/shared/ui';
import {
  createAppLifecycleGatewayStub,
  createAppLoggerStub,
  createSpeechRecognizerStub,
  createTestDi,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useIsFocused } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { RECOGNIZER_END_TIMEOUT_MS } from '../constants/voice.constants';
import { useDictation } from './use-dictation';

const CLIENT_ERROR = '말을 글자로 바꾸다가 문제가 생겼어요. 다시 시도해주세요.';

function DictationProbe() {
  const [title, setTitle] = useState('');
  const [{ isListening }, { start, stop }] = useDictation({ onResult: setTitle });

  return (
    <>
      <Pressable
        testID="mic"
        // 권한 창이 떠 있는 동안 끝나지 않는 일이라 누름이 기다리지 않는다
        onPress={() => {
          start().catch(jest.fn());
        }}
      />
      <Pressable testID="stop" onPress={stop} />
      <Text testID="title">{title}</Text>
      <Text testID="listening">{String(isListening)}</Text>
    </>
  );
}

async function renderDictation() {
  const speechRecognizer = createSpeechRecognizerStub();
  const appLifecycle = createAppLifecycleGatewayStub();
  const { unmount, rerender } = await renderScreen(<DictationProbe />, {
    di: createTestDi({
      ports: { speechRecognizer, appLifecycle, logger: createAppLoggerStub() },
    }),
    withOverlay: true,
  });
  return { speechRecognizer, appLifecycle, unmount, rerender };
}

/** 누른 뒤 권한 확인이 끝나 인식기에 시작을 맡길 때까지 기다린다 */
async function pressMic() {
  await fireEvent.press(screen.getByTestId('mic'));
  await act(async () => jest.advanceTimersByTimeAsync(0));
}

/** 마이크를 눌러 인식기가 시작을 알린 받아쓰기 */
async function renderListeningDictation() {
  const session = await renderDictation();
  await pressMic();
  await act(async () => session.speechRecognizer.emit({ type: 'start' }));
  return session;
}

const say = (speechRecognizer: ReturnType<typeof createSpeechRecognizerStub>, transcript: string) =>
  act(async () =>
    speechRecognizer.emit({ type: 'result', transcript, isFinal: true, segments: [] }),
  );

describe('useDictation', () => {
  setupFakeTimersPerTest({ advanceTimers: true });

  it('내가 시작한 받아쓰기 결과만 입력에 넣는다', async () => {
    // Given
    const { speechRecognizer } = await renderDictation();
    await say(speechRecognizer, '남의 결과');

    // When
    await pressMic();
    await say(speechRecognizer, '장보기');

    // Then
    expect(speechRecognizer.start).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'dictation' }),
    );
    expect(screen.getByTestId('title')).toHaveTextContent('장보기');
  });

  it('받아쓰기를 시작한 직후 시작 이벤트 전에 다시 눌러도 인식기를 한 번만 시작한다', async () => {
    // Given
    const { speechRecognizer } = await renderDictation();
    await pressMic();

    // When
    await pressMic();

    // Then
    expect(speechRecognizer.start).toHaveBeenCalledTimes(1);
  });

  it('직접 멈춘 뒤 인식기가 client로 답해도 오류를 띄우지 않고 정상으로 끝낸다', async () => {
    // Given
    const { speechRecognizer } = await renderListeningDictation();

    // When
    await fireEvent.press(screen.getByTestId('stop'));
    await act(async () => speechRecognizer.emit({ type: 'error', code: 'client' }));
    await act(async () => speechRecognizer.emit({ type: 'end' }));

    // Then
    expect(screen.getByTestId('listening')).toHaveTextContent('false');
    expect(screen.queryByText(CLIENT_ERROR)).toBeNull();
  });

  it('멈추지 않았는데 오는 client는 실패라 알리고 듣기를 끝낸다', async () => {
    // Given
    const { speechRecognizer } = await renderListeningDictation();

    // When
    await act(async () => speechRecognizer.emit({ type: 'error', code: 'client' }));

    // Then
    expect(await screen.findByText(CLIENT_ERROR)).toBeOnTheScreen();
    expect(screen.getByTestId('listening')).toHaveTextContent('false');
  });

  describe('마이크 놓기', () => {
    it('멈추라고 했는데 인식기가 답하지 않으면 잠시 뒤 놓고 다시 누를 수 있게 한다', async () => {
      // Given
      const { speechRecognizer } = await renderListeningDictation();
      await fireEvent.press(screen.getByTestId('stop'));

      // When
      await act(async () => jest.advanceTimersByTimeAsync(RECOGNIZER_END_TIMEOUT_MS));

      // Then
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('listening')).toHaveTextContent('false');

      // When
      await pressMic();

      // Then
      expect(speechRecognizer.start).toHaveBeenCalledTimes(2);
    });

    it('앱이 뒤로 가면 답을 기다리지 않고 놓고 들은 글자는 칸에 남는다', async () => {
      // Given
      const { speechRecognizer, appLifecycle } = await renderListeningDictation();
      await say(speechRecognizer, '장보기');

      // When
      await act(async () => appLifecycle.emit('background'));

      // Then
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('listening')).toHaveTextContent('false');
      expect(screen.getByTestId('title')).toHaveTextContent('장보기');
    });

    it('권한을 묻는 사이 화면이 가려지면 허용해도 인식기를 시작하지 않는다', async () => {
      // Given
      const { speechRecognizer, rerender } = await renderDictation();
      const permission = Promise.withResolvers<{ status: 'granted'; canAskAgain: boolean }>();
      speechRecognizer.getPermission.mockReturnValue(permission.promise);
      await pressMic();

      // When
      jest.mocked(useIsFocused).mockReturnValue(false);
      await rerender(<DictationProbe />);
      await act(async () => permission.resolve({ status: 'granted', canAskAgain: true }));

      // Then
      expect(speechRecognizer.start).not.toHaveBeenCalled();
    });

    it('화면이 내려가면 듣던 세션을 끊고 구독을 푼다', async () => {
      // Given
      const { speechRecognizer, appLifecycle, unmount } = await renderListeningDictation();

      // When
      await act(async () => unmount());

      // Then
      expect(speechRecognizer.abort).toHaveBeenCalledTimes(1);
      expect(speechRecognizer.getListenerCount()).toBe(0);
      expect(appLifecycle.getListenerCount()).toBe(0);
    });
  });
});
