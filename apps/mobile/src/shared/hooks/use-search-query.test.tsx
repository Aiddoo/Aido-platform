import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, renderHook } from '@testing-library/react-native';

import { useSearchQuery } from './use-search-query';

const SETTLE_DELAY_MS = 300;

describe('useSearchQuery', () => {
  setupFakeTimersPerTest();

  it('입력이 멈추고 300ms가 지나야 마지막 글로 찾는다', async () => {
    // Given
    const { result } = await renderHook(() => useSearchQuery());

    // When
    await act(() => result.current.changeQuery('장'));
    await act(() => jest.advanceTimersByTimeAsync(SETTLE_DELAY_MS - 1));
    await act(() => result.current.changeQuery('장보기'));
    await act(() => jest.advanceTimersByTimeAsync(SETTLE_DELAY_MS - 1));
    const beforeSettled = result.current;
    await act(() => jest.advanceTimersByTimeAsync(1));

    // Then
    expect(beforeSettled).toMatchObject({ query: '장보기', settledQuery: '' });
    expect(result.current).toMatchObject({ query: '장보기', settledQuery: '장보기' });
  });

  it('검색 버튼을 누르면 바로 찾고, 기다리던 앞 입력이 뒤늦게 덮지 않는다', async () => {
    // Given
    const { result } = await renderHook(() => useSearchQuery());
    await act(() => result.current.changeQuery('장'));

    // When
    await act(() => result.current.submitQuery('운동'));
    const submitted = result.current;
    await act(() => jest.advanceTimersByTimeAsync(SETTLE_DELAY_MS));

    // Then
    expect(submitted).toMatchObject({ query: '운동', settledQuery: '운동' });
    expect(result.current.settledQuery).toBe('운동');
  });

  it.each(['', '  '])('글을 다 지워 %j이 남으면 기다리지 않는다', async (cleared) => {
    // Given
    const { result } = await renderHook(() => useSearchQuery());
    await act(() => result.current.submitQuery('운동'));

    // When
    await act(() => result.current.changeQuery(cleared));

    // Then
    expect(result.current).toMatchObject({ query: cleared, settledQuery: cleared });
  });
});
