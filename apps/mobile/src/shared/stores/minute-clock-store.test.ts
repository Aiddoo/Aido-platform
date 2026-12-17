import { getNowInstant } from '@src/shared/date/clock';
import { createAppLifecycleGatewayStub } from '@src/testing/core';
import { setupFakeTimersPerTest } from '@src/testing/timers';

import { createAppMinuteClock, toMinuteStart } from './minute-clock-store';

function setup(initialState: 'active' | 'background' = 'active') {
  const appLifecycle = createAppLifecycleGatewayStub(initialState);
  const store = createAppMinuteClock({ appLifecycle, now: getNowInstant });
  return { appLifecycle, store };
}

describe('createAppMinuteClock', () => {
  setupFakeTimersPerTest({ now: new Date('2026-11-03T09:00:30.000Z') });

  it('백그라운드에서 처음 구독하면 앱이 돌아올 때까지 예약하지 않는다', () => {
    // Given
    const { appLifecycle, store } = setup('background');

    // When
    const unsubscribe = store.subscribe(jest.fn());
    const timersInBackground = jest.getTimerCount();
    appLifecycle.emit('active');
    const timersInForeground = jest.getTimerCount();
    unsubscribe();

    // Then
    expect(timersInBackground).toBe(0);
    expect(timersInForeground).toBe(1);
    expect(appLifecycle.getListenerCount()).toBe(0);
  });

  it.each(['분 경계', '앱 복귀'])(
    '%s 알림 중 마지막 구독이 끝나면 다시 예약하지 않는다',
    (event) => {
      // Given
      const { appLifecycle, store } = setup();
      const unsubscribe = store.subscribe(() => unsubscribe());

      // When
      if (event === '분 경계') {
        jest.advanceTimersByTime(30_000);
      } else {
        appLifecycle.emit('background');
        appLifecycle.emit('active');
      }

      // Then
      expect(appLifecycle.getListenerCount()).toBe(0);
      expect(jest.getTimerCount()).toBe(0);
    },
  );

  it('같은 분 안에서는 같은 시각을 돌려준다', () => {
    // Given
    const { store } = setup();
    const first = store.getSnapshot();

    // When
    jest.setSystemTime(new Date('2026-11-03T09:00:59.000Z'));

    // Then
    expect(store.getSnapshot()).toBe(first);
    expect(first).toBe(toMinuteStart(Date.parse('2026-11-03T09:00:00.000Z')));
  });

  it('다음 분 경계에 한 번 알리고 다시 예약한다', () => {
    // Given
    const { store } = setup();
    const onChange = jest.fn();
    store.subscribe(onChange);

    // When
    jest.advanceTimersByTime(29_999);
    const beforeBoundary = onChange.mock.calls.length;
    jest.advanceTimersByTime(1 + 60_000);

    // Then
    expect(beforeBoundary).toBe(0);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(store.getSnapshot()).toBe(Date.parse('2026-11-03T09:02:00.000Z'));
  });

  it('앱이 뒤에 있으면 타이머를 멈추고 돌아오면 바로 실제 지금으로 알린다', () => {
    // Given
    const { appLifecycle, store } = setup();
    const onChange = jest.fn();
    store.subscribe(onChange);

    // When
    // 하루 뒤 오프라인 상태로 다시 연다
    appLifecycle.emit('background');
    jest.advanceTimersByTime(60_000 * 5);
    jest.setSystemTime(new Date('2026-11-04T10:15:10.000Z'));
    const whileBackground = onChange.mock.calls.length;
    appLifecycle.emit('active');

    // Then
    expect(whileBackground).toBe(0);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).toBe(Date.parse('2026-11-04T10:15:00.000Z'));
  });

  it('마지막 구독이 끝나면 타이머와 앱 상태 구독을 푼다', () => {
    // Given
    const { appLifecycle, store } = setup();
    const onChange = jest.fn();
    const unsubscribe = store.subscribe(onChange);

    // When
    unsubscribe();
    jest.advanceTimersByTime(120_000);

    // Then
    expect(appLifecycle.getListenerCount()).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });
});
