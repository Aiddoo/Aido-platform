import type { AppLifecycleGateway } from '@src/core/ports/app-lifecycle-gateway';
import { MINUTE_MS } from '@src/shared/constants/time-units';
import { type Instant, toEpochMs } from '@src/shared/date/instant';

export function toMinuteStart(ms: number): number {
  return Math.floor(ms / MINUTE_MS) * MINUTE_MS;
}

export function createAppMinuteClock({
  appLifecycle,
  now,
}: {
  appLifecycle: AppLifecycleGateway;
  now: () => Instant;
}) {
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopListening: (() => void) | null = null;

  const cancel = () => {
    if (timer != null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const schedule = () => {
    cancel();
    if (listeners.size === 0 || appLifecycle.getCurrentState() !== 'active') {
      return;
    }
    const current = toEpochMs(now());
    timer = setTimeout(tick, toMinuteStart(current) + MINUTE_MS - current);
  };

  const tick = () => {
    // 알림 중 마지막 구독이 끝나도 다음 타이머를 취소할 수 있게 먼저 예약한다.
    schedule();
    for (const listener of listeners) {
      listener();
    }
  };

  return {
    subscribe: (onStoreChange: () => void) => {
      listeners.add(onStoreChange);
      if (stopListening == null) {
        stopListening = appLifecycle.subscribe((state) => {
          if (state === 'active') {
            tick();
          } else {
            cancel();
          }
        });
        schedule();
      }
      return () => {
        listeners.delete(onStoreChange);
        if (listeners.size === 0) {
          cancel();
          stopListening?.();
          stopListening = null;
        }
      };
    },
    getSnapshot: (): number => toMinuteStart(toEpochMs(now())),
  };
}

export type MinuteClockStore = ReturnType<typeof createAppMinuteClock>;
