import { setupFakeTimersPerTest } from '@src/testing/timers';
import { renderHook } from '@testing-library/react-native';
import { NavigationRouteContext } from 'expo-router/react-navigation';
import type { PropsWithChildren } from 'react';

import { useNavigationTap } from './use-navigation-tap';

/** 가드 간격(600ms)보다 확실히 긴 시간 */
const AFTER_GUARD_MS = 700;

function renderTap(onTap: () => void, screenKey: string | null) {
  const route = screenKey == null ? undefined : { key: screenKey, name: screenKey };
  const wrapper = ({ children }: PropsWithChildren) => (
    <NavigationRouteContext value={route}>{children}</NavigationRouteContext>
  );
  return renderHook(
    () => ({ firstRow: useNavigationTap(onTap), secondRow: useNavigationTap(onTap) }),
    { wrapper },
  );
}

describe('useNavigationTap', () => {
  setupFakeTimersPerTest();

  it('다시 그리기 전에 저장한 함수도 같은 인자를 최신 핸들러에 전달한다', async () => {
    // Given
    const previous = jest.fn();
    const latest = jest.fn();
    const { result, rerender } = await renderHook(
      ({ onTap }: { onTap: (id: number, label: string) => void }) => useNavigationTap(onTap),
      { initialProps: { onTap: previous } },
    );
    const tap = result.current;

    // When
    await rerender({ onTap: latest });
    tap(12, '장보기');

    // Then
    expect(result.current).toBe(tap);
    expect(latest).toHaveBeenCalledWith(12, '장보기');
    expect(previous).not.toHaveBeenCalled();
  });

  it('한 화면의 두 줄을 잇달아 누르면 처음 하나만 연다', async () => {
    // Given
    const onTap = jest.fn();
    const { result } = await renderTap(onTap, 'reports');

    // When
    result.current.firstRow();
    result.current.secondRow();

    // Then
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('가드 시간이 지나면 다른 줄도 연다', async () => {
    // Given
    const onTap = jest.fn();
    const { result } = await renderTap(onTap, 'reports');

    // When
    result.current.firstRow();
    await jest.advanceTimersByTimeAsync(AFTER_GUARD_MS);
    result.current.secondRow();

    // Then
    expect(onTap).toHaveBeenCalledTimes(2);
  });

  it('새로 열린 화면의 첫 누름은 앞 화면의 누름에 막히지 않는다', async () => {
    // Given
    const onTap = jest.fn();
    const { result: list } = await renderTap(onTap, 'reports');
    const { result: detail } = await renderTap(onTap, 'report-detail');

    // When
    list.current.firstRow();
    detail.current.firstRow();

    // Then
    expect(onTap).toHaveBeenCalledTimes(2);
  });

  it('화면 밖에서는 부른 곳마다 따로 막는다', async () => {
    // Given
    const onTap = jest.fn();
    const { result } = await renderTap(onTap, null);

    // When
    result.current.firstRow();
    result.current.firstRow();
    result.current.secondRow();

    // Then
    expect(onTap).toHaveBeenCalledTimes(2);
  });
});
