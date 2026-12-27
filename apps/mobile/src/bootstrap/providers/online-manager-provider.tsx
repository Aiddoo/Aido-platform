import type { PropsWithChildren } from 'react';
import { useEffect } from 'react';

import { connectOnlineManager } from '../query/online-manager';
import { useErrorReporter, useNetworkStatus } from './di-context';

export function OnlineManagerProvider({ children }: PropsWithChildren) {
  const networkStatus = useNetworkStatus();
  const errorReporter = useErrorReporter();

  useEffect(
    () => connectOnlineManager({ networkStatus, errorReporter }),
    [networkStatus, errorReporter],
  );

  return children;
}
