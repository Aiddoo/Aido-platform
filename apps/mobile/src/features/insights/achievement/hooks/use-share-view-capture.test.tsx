import '@src/shared/i18n/init';
import {
  createSystemShareGatewayStub,
  createViewCaptureGatewayStub,
  createTestDi,
} from '@src/testing/core';
import { renderScreenHook } from '@src/testing/render';
import { act, screen } from '@testing-library/react-native';

import { useShareViewCapture } from './use-share-view-capture';

async function setup() {
  const systemShare = createSystemShareGatewayStub();
  const viewCapture = createViewCaptureGatewayStub();
  const viewRef = { current: { capture: async () => 'file:///ref.png' } };
  const hook = await renderScreenHook(
    () => useShareViewCapture({ viewShotRef: viewRef, onShare: jest.fn() }),
    {
      di: createTestDi({ ports: { systemShare, viewCapture } }),
    },
  );
  return { ...hook, systemShare, viewCapture, viewRef };
}

describe('useShareViewCapture', () => {
  it('공유 창을 닫아도 수신 앱이 읽을 수 있게 이미지를 남긴다', async () => {
    // Given
    const { result, systemShare, viewCapture, viewRef } = await setup();
    viewCapture.capture.mockResolvedValue('file:///captured.png');

    // When
    await act(async () => result.current.shareCapture());

    // Then
    expect(viewCapture.capture).toHaveBeenCalledWith(viewRef.current);
    expect(systemShare.shareImage).toHaveBeenCalledWith('file:///captured.png');
    expect(viewCapture.release).not.toHaveBeenCalled();
  });

  it('공유 창을 열지 못하면 방금 찍은 파일만 한 번 지우고 실패를 알린다', async () => {
    // Given
    const { result, systemShare, viewCapture } = await setup();
    const fileUri = 'file:///certificate.png';
    viewCapture.capture.mockResolvedValue(fileUri);
    systemShare.shareImage.mockRejectedValue(new Error('Sharing unavailable'));

    // When
    await act(async () => result.current.shareCapture());

    // Then
    expect(await screen.findAllByText('공유하지 못했어요')).toHaveLength(1);
    expect(viewCapture.release).toHaveBeenCalledTimes(1);
    expect(viewCapture.release).toHaveBeenCalledWith(fileUri);
    expect(result.current.isSharing).toBe(false);
  });

  it('이미지 공유가 안 되는 기기에서는 찍지 않는다', async () => {
    // Given
    const { result, systemShare, viewCapture } = await setup();
    systemShare.isFileShareAvailable.mockResolvedValue(false);

    // When
    await act(async () => result.current.shareCapture());

    // Then
    expect(viewCapture.capture).not.toHaveBeenCalled();
    expect(systemShare.shareImage).not.toHaveBeenCalled();
    expect(viewCapture.release).not.toHaveBeenCalled();
  });

  it('찍지 못하면 공유하지 않는다', async () => {
    // Given
    const { result, systemShare, viewCapture } = await setup();
    viewCapture.capture.mockResolvedValue(null);

    // When
    await act(async () => result.current.shareCapture());

    // Then
    expect(systemShare.shareImage).not.toHaveBeenCalled();
    expect(viewCapture.release).not.toHaveBeenCalled();
    expect(result.current.isSharing).toBe(false);
  });
});
