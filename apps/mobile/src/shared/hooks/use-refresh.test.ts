import { act, renderHook } from '@testing-library/react-native';

import { useRefresh } from './use-refresh';

describe('useRefresh', () => {
  it('같은 목록을 두 번 당겨도 한 번만 받고 두 호출 모두 완료를 기다린다', async () => {
    // Given
    const response = Promise.withResolvers<void>();
    let requests = 0;
    const { result } = await renderHook(() =>
      useRefresh(() => {
        requests += 1;
        return response.promise;
      }),
    );
    const completions: number[] = [];

    // When
    await act(async () => {
      result.current[1]().then(() => completions.push(1));
      result.current[1]().then(() => completions.push(2));
    });

    // Then
    expect(requests).toBe(1);
    expect(result.current[0]).toBe(true);
    expect(completions).toEqual([]);

    // When
    await act(async () => response.resolve());

    // Then
    expect(result.current[0]).toBe(false);
    expect(completions).toEqual([1, 2]);
  });

  it('이전 날짜의 응답이 도착해도 새 날짜의 새로고침 표시는 유지한다', async () => {
    // Given
    const today = Promise.withResolvers<void>();
    const tomorrow = Promise.withResolvers<void>();
    const { result, rerender } = await renderHook(
      (day: string) => useRefresh(() => (day === 'today' ? today.promise : tomorrow.promise), day),
      { initialProps: 'today' },
    );
    await act(async () => {
      result.current[1]();
    });

    // When
    await rerender('tomorrow');

    // Then
    expect(result.current[0]).toBe(false);

    // When
    await act(async () => {
      result.current[1]();
      today.resolve();
    });

    // Then
    expect(result.current[0]).toBe(true);

    // When
    await act(async () => tomorrow.resolve());

    // Then
    expect(result.current[0]).toBe(false);
  });

  it('동기 오류도 호출자에게 전달하고 다음 당김을 허용한다', async () => {
    // Given
    let attempts = 0;
    const { result } = await renderHook(() =>
      useRefresh(() => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('offline');
        }
        return Promise.resolve();
      }),
    );

    // When
    await act(async () => {
      await expect(result.current[1]()).rejects.toThrow('offline');
    });
    await act(async () => result.current[1]());

    // Then
    expect(result.current[0]).toBe(false);
    expect(attempts).toBe(2);
  });
});
