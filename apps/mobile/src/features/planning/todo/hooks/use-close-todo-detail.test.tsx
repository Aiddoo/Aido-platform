import { renderHook } from '@testing-library/react-native';
import { router, useLocalSearchParams, usePathname } from 'expo-router';

import { useCloseTodoDetail } from './use-close-todo-detail';

describe('useCloseTodoDetail', () => {
  it('펼친 피드의 옆 칸에서는 화면을 떠나지 않고 고른 할 일과 댓글 위치만 푼다', async () => {
    // Given
    jest.mocked(usePathname).mockReturnValue('/feed');
    jest.mocked(useLocalSearchParams).mockReturnValue({ todoId: '5', comment: 'ckcomment0001' });
    const { result } = await renderHook(() => useCloseTodoDetail());

    // When
    result.current();

    // Then
    expect(jest.mocked(router.setParams).mock.calls[0]?.[0]).toStrictEqual({
      todoId: undefined,
      comment: undefined,
      sort: undefined,
    });
    expect(router.back).not.toHaveBeenCalled();
  });

  it('상세 화면에서는 뒤로 가고 주소의 할 일은 건드리지 않는다', async () => {
    // Given
    jest.mocked(usePathname).mockReturnValue('/todo/5');
    jest.mocked(useLocalSearchParams).mockReturnValue({ todoId: '5' });
    const { result } = await renderHook(() => useCloseTodoDetail());

    // When
    result.current();

    // Then
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.setParams).not.toHaveBeenCalled();
  });
});
