import { createPendingResponse, createTestDi, createTestQueryClient } from '@src/testing/core';
import { renderScreenHook } from '@src/testing/render';
import { useQuery } from '@tanstack/react-query';
import { act } from '@testing-library/react-native';
import { useIsFocused } from 'expo-router';

import { useRefreshOnFocus } from './use-refresh-on-focus';

const STALE_KEY = ['memo', 'stale'] as const;
const FRESH_KEY = ['memo', 'fresh'] as const;

async function renderTab() {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(STALE_KEY, 'cached');
  queryClient.setQueryData(FRESH_KEY, 'cached');
  const fetchStale = jest.fn(async () => 'server');
  const fetchFresh = jest.fn(async () => 'server');
  jest.mocked(useIsFocused).mockReturnValue(true);
  const { rerender } = await renderScreenHook(
    () => {
      useQuery({
        queryKey: STALE_KEY,
        queryFn: fetchStale,
        staleTime: 0,
        refetchOnMount: false,
      });
      useQuery({ queryKey: FRESH_KEY, queryFn: fetchFresh, staleTime: Infinity });
      useRefreshOnFocus();
    },
    { di: createTestDi({ ports: { queryClient } }) },
  );
  const setFocused = async (isFocused: boolean) => {
    jest.mocked(useIsFocused).mockReturnValue(isFocused);
    await act(async () => rerender(undefined));
  };

  return { queryClient, fetchStale, fetchFresh, setFocused };
}

describe('useRefreshOnFocus', () => {
  it('처음 보일 때는 받지 않고, 다른 탭에서 돌아오면 낡은 조회만 한 번 다시 받는다', async () => {
    // Given
    const { fetchStale, fetchFresh, setFocused } = await renderTab();
    const fetchesOnFirstShow = fetchStale.mock.calls.length;

    // When
    await setFocused(false);
    await setFocused(true);

    // Then
    expect(fetchesOnFirstShow).toBe(0);
    expect(fetchStale).toHaveBeenCalledTimes(1);
    expect(fetchFresh).not.toHaveBeenCalled();
  });

  it('보내는 중인 변경이 있으면 바꾸기 전 값으로 덮지 않게 받지 않는다', async () => {
    // Given
    const { queryClient, fetchStale, setFocused } = await renderTab();
    const pending = createPendingResponse('saved');
    const saving = queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: () => pending.response })
      .execute(undefined);

    // When
    await setFocused(false);
    await setFocused(true);

    // Then
    expect(fetchStale).not.toHaveBeenCalled();
    pending.settle();
    await saving;
  });
});
