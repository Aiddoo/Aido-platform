import { renderHook } from '@testing-library/react-native';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import type { PropsWithChildren } from 'react';

import { useShownHeaderHeight } from './use-shown-header-height';

let nativeHeight = 0;

function NativeHeader({ children }: PropsWithChildren) {
  return <HeaderHeightContext value={nativeHeight}>{children}</HeaderHeightContext>;
}

describe('useShownHeaderHeight', () => {
  it('배치 전의 0은 넘기고 앞 높이를 쓰다가, 새 높이가 오면 따른다', async () => {
    // Given
    nativeHeight = 80;
    const { result, rerender } = await renderHook(useShownHeaderHeight, { wrapper: NativeHeader });

    // When
    nativeHeight = 0;
    await rerender(undefined);
    const beforeLayout = result.current;
    nativeHeight = 88;
    await rerender(undefined);

    // Then
    expect(beforeLayout).toBe(80);
    expect(result.current).toBe(88);
  });
});
