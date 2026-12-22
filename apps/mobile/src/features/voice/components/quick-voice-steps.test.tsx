import '@src/shared/i18n/init';
import { createExternalLinkGatewayStub, createTestDi } from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { fireEvent, screen } from '@testing-library/react-native';

import { createCaptureState, createTranscript } from '../__tests__/voice.fixtures';
import { QuickVoiceFailed } from './quick-voice-steps';

describe('QuickVoiceFailed', () => {
  const planningFailed = createCaptureState({
    status: 'failed',
    reason: 'planning-failed',
    transcript: createTranscript({ sentences: ['말한 내용.'] }),
  });

  it('정리가 동의 때문에 막혔으면 들은 글자 안내 대신 동의가 필요하다고 보인다', async () => {
    // When
    await renderScreen(
      <QuickVoiceFailed
        state={planningFailed}
        isConsentRequired
        onResume={jest.fn()}
        onRetryPlanning={jest.fn()}
        onFinish={jest.fn()}
      />,
    );

    // Then
    expect(screen.getByText(/AI 동의가 필요해요/)).toBeTruthy();
    expect(screen.getByText('내용 확인하기')).toBeTruthy();
    expect(screen.queryByText('다시 정리')).toBeNull();
  });

  it('글자를 못 받고 실패했으면 남겨뒀다고 말하지 않는다', async () => {
    // Given
    const nothingHeard = createCaptureState({ status: 'failed', reason: 'audio-capture' });

    // When
    await renderScreen(
      <QuickVoiceFailed
        state={nothingHeard}
        onResume={jest.fn()}
        onRetryPlanning={jest.fn()}
        onFinish={jest.fn()}
      />,
    );

    // Then
    expect(screen.getByText(/아직 들은 내용이 없어요/)).toBeTruthy();
    expect(screen.queryByText(/남겨뒀어요/)).toBeNull();
  });

  it('다른 이유로 실패했으면 들은 글자를 남겼다고 보인다', async () => {
    // When
    await renderScreen(
      <QuickVoiceFailed
        state={planningFailed}
        onResume={jest.fn()}
        onRetryPlanning={jest.fn()}
        onFinish={jest.fn()}
      />,
    );

    // Then
    expect(screen.getByText(/들은 내용은 남겨뒀어요/)).toBeTruthy();
  });

  it('입력 칸에 친 글자를 그대로 뒀으면 들은 글자가 칸에 있다고 말하지 않는다', async () => {
    // When
    await renderScreen(
      <QuickVoiceFailed
        state={planningFailed}
        isTypedTextKept
        onResume={jest.fn()}
        onRetryPlanning={jest.fn()}
        onFinish={jest.fn()}
      />,
    );

    // Then
    expect(screen.getByText(/입력 칸에 옮기지 않았어요/)).toBeTruthy();
    expect(screen.queryByText(/직접 고쳐주세요/)).toBeNull();
  });

  it('권한이 꺼져 멈췄으면 설정으로 보내고 들은 글자로는 여기까지 정리할 수 있다', async () => {
    // Given
    const externalLink = createExternalLinkGatewayStub();
    const onFinish = jest.fn();
    await renderScreen(
      <QuickVoiceFailed
        state={createCaptureState({
          status: 'failed',
          reason: 'not-allowed',
          transcript: createTranscript({ sentences: ['말한 내용.'] }),
        })}
        onResume={jest.fn()}
        onRetryPlanning={jest.fn()}
        onFinish={onFinish}
      />,
      { di: createTestDi({ ports: { externalLink } }) },
    );

    // When
    await fireEvent.press(screen.getByText('설정 열기'));
    await fireEvent.press(screen.getByText('여기까지 정리'));

    // Then
    expect(screen.getByText(/마이크나 음성 인식이 꺼져 있어요/)).toBeTruthy();
    expect(screen.queryByText('이어서 말하기')).toBeNull();
    expect(externalLink.openSettings).toHaveBeenCalledTimes(1);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });
});
