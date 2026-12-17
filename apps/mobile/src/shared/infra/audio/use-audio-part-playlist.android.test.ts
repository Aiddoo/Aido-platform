import { renderHook } from '@testing-library/react-native';
import { setAudioModeAsync } from 'expo-audio';

import { useAudioPartPlaylist } from './use-audio-part-playlist';

describe('useAudioPartPlaylist (Android)', () => {
  it('통화가 시작되면 재생을 멈출 수 있도록 오디오 포커스를 요청한다', async () => {
    // Given
    const { result } = await renderHook(() =>
      useAudioPartPlaylist({ uris: ['file:///part.wav'], updateIntervalMs: 100 }),
    );

    // When
    await result.current.prepareForPlayback();

    // Then
    expect(setAudioModeAsync).toHaveBeenCalledWith(
      expect.objectContaining({ interruptionMode: 'doNotMix' }),
    );
  });
});
