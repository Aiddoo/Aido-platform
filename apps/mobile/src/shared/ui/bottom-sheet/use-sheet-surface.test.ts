import { renderHook } from '@testing-library/react-native';

import { useSheetSurface } from './use-sheet-surface';

describe('iPhone의 시트 면', () => {
  it('폭을 정하지 않아 펼친 Duo에서도 시트가 화면 아래에 붙어 키보드 위로 올라온다', async () => {
    // When
    const { result } = await renderHook(() => useSheetSurface());

    // Then
    expect(result.current.maxContentWidth).toBeUndefined();
  });
});
