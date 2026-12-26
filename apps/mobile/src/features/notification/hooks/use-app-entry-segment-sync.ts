import { usePushNotificationEntryStore } from '@src/bootstrap/providers/di-context';
import { isAppEntrySegment } from '@src/shared/navigation/app-entry-segment';
import { useSegments } from 'expo-router';
import { useLayoutEffect } from 'react';

/** URL마다 다시 그려지므로 레이아웃이 아니라 null 자식(`RouteWatchers`)이 부르고, 그리기 전에 적어 스플래시 판단이 늦지 않는다 */
export function useAppEntrySegmentSync(): void {
  const store = usePushNotificationEntryStore();
  const [firstSegment] = useSegments();
  const isAtAppEntry = isAppEntrySegment(firstSegment);

  useLayoutEffect(() => {
    store.markAppEntry(isAtAppEntry);
  }, [store, isAtAppEntry]);
}
