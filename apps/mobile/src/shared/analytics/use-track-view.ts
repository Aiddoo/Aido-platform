import { useAnalytics } from '@src/shared/di/shared-di-context';
import { useEffect, useEffectEvent, useRef } from 'react';

import type { TrackArguments } from './schemas/analytics-event.schema';

interface TrackedView {
  key: string;
  event: Extract<TrackArguments, [string, unknown]>;
}

// 한 번 마운트된 동안은 포커스가 돌아와도 같은 키의 보기를 다시 세지 않는다.
export function useTrackView(view: TrackedView | null): void {
  const analytics = useAnalytics();
  const trackedKeysRef = useRef(new Set<string>());
  const key = view?.key ?? null;
  const emit = useEffectEvent(() => {
    if (view != null) {
      analytics.trackEvent(...view.event);
    }
  });

  useEffect(() => {
    if (key == null || trackedKeysRef.current.has(key)) {
      return;
    }
    trackedKeysRef.current.add(key);
    emit();
  }, [key]);
}
