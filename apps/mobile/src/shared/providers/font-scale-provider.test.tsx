import { createMemoryObservableSyncStorage } from '@src/testing/core';
import { act, renderHook } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { FontScaleProvider, useFontScale } from './font-scale-provider';

const createWrapper =
  (syncStorage = createMemoryObservableSyncStorage()) =>
  ({ children }: PropsWithChildren) => (
    <FontScaleProvider syncStorage={syncStorage}>{children}</FontScaleProvider>
  );

describe('useFontScale', () => {
  it('저장된 값이 없으면 medium으로 초기화된다', async () => {
    // Given
    const storage = createMemoryObservableSyncStorage();

    // When
    const { result } = await renderHook(() => useFontScale(), { wrapper: createWrapper(storage) });

    // Then
    expect(result.current.fontScale).toBe('medium');
  });

  it('저장된 값으로 초기화된다', async () => {
    // Given
    const storage = createMemoryObservableSyncStorage();
    storage.set('aido_font_scale', 'large');

    // When
    const { result } = await renderHook(() => useFontScale(), { wrapper: createWrapper(storage) });

    // Then
    expect(result.current.fontScale).toBe('large');
  });

  it('setFontScale 호출 시 상태와 스토리지를 업데이트한다', async () => {
    // Given
    const storage = createMemoryObservableSyncStorage();
    const { result } = await renderHook(() => useFontScale(), { wrapper: createWrapper(storage) });

    // When
    await act(() => {
      result.current.setFontScale('xlarge');
    });

    // Then
    expect(result.current.fontScale).toBe('xlarge');
    expect(storage.get('aido_font_scale')).toBe('xlarge');
  });
});
