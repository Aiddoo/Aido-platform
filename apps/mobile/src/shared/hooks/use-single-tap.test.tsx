import { setupFakeTimersPerTest } from '@src/testing/timers';
import { renderHook } from '@testing-library/react-native';

import { useSingleTap } from './use-single-tap';

/** 가드 간격(600ms)보다 확실히 긴 시간 */
const AFTER_GUARD_MS = 700;

/** 마운트가 건 React 타이머가 끝나는 시간 */
const RENDER_SETTLE_MS = 10;

describe('useSingleTap', () => {
  setupFakeTimersPerTest();

  it('다시 그리기 전에 저장한 함수도 같은 인자를 최신 핸들러에 전달한다', async () => {
    // Given
    const previous = jest.fn();
    const latest = jest.fn();
    const { result, rerender } = await renderHook(
      ({ onTap }: { onTap: (id: number, label: string) => void }) => useSingleTap(onTap),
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

  it('짧은 간격의 연타는 한 번만 실행한다', async () => {
    // Given
    const onTap = jest.fn();
    const { result } = await renderHook(() => useSingleTap(onTap));

    // When
    // 같은 프레임에 세 번 들어온 탭
    result.current();
    result.current();
    result.current();

    // Then
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('가드 시간이 지나면 다시 실행한다', async () => {
    // Given
    const onTap = jest.fn();
    const { result } = await renderHook(() => useSingleTap(onTap));

    // When
    result.current();
    await jest.advanceTimersByTimeAsync(AFTER_GUARD_MS);
    result.current();

    // Then
    expect(onTap).toHaveBeenCalledTimes(2);
  });

  it('서로 다른 동작은 각자의 가드를 가져 연달아 실행된다', async () => {
    // Given
    // 예: 모달을 닫고 곧바로 다른 화면으로 이동하는 흐름
    const dismiss = jest.fn();
    const navigate = jest.fn();
    const { result } = await renderHook(() => ({
      dismiss: useSingleTap(dismiss),
      navigate: useSingleTap(navigate),
    }));

    // When
    result.current.dismiss();
    result.current.navigate();

    // Then
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  describe('언마운트', () => {
    it('화면이 내려가면 남은 가드 타이머를 지운다', async () => {
      // Given
      const { result, unmount } = await renderHook(() => useSingleTap(jest.fn()));
      // 마운트가 건 React 타이머를 먼저 흘려 가드 타이머만 남긴다
      await jest.advanceTimersByTimeAsync(RENDER_SETTLE_MS);
      result.current();
      const guardTimerCount = jest.getTimerCount();

      // When
      await unmount();
      await jest.advanceTimersByTimeAsync(RENDER_SETTLE_MS);

      // Then
      expect(guardTimerCount).toBe(1);
      expect(jest.getTimerCount()).toBe(0);
    });
  });
});
