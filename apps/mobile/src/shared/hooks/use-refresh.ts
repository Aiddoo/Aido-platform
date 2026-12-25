import { useState } from 'react';

export function useRefresh(refetch: () => Promise<unknown>) {
  const [isRefreshing, setIsRefreshing] = useState(false);

  // React Compiler가 건너뛰는 try…finally 대신 Promise의 finally다
  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refetch().finally(() => setIsRefreshing(false));
  };

  return [isRefreshing, handleRefresh] as const;
}
