import { useQueryClient } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';

/**
 * 탭의 첫 화면은 한 번 뜨면 계속 붙어 있어 돌아와도 `refetchOnMount`가 돌지 않는다. 돌아올 때 낡은 조회만 다시 받는다.
 * https://tanstack.com/query/v5/docs/framework/react/react-native#refresh-on-screen-focus
 */
export function useRefreshOnFocus() {
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();
  const hasShownRef = useRef(false);

  useEffect(() => {
    if (!isFocused) {
      return;
    }
    if (!hasShownRef.current) {
      hasShownRef.current = true;
      return;
    }
    // 보내는 중인 변경은 끝나며 스스로 맞춘다. 먼저 받으면 바꾸기 전 값이 화면에 돌아온다
    if (0 < queryClient.isMutating()) {
      return;
    }
    queryClient.refetchQueries({ type: 'active', stale: true }).catch(noop);
  }, [isFocused, queryClient]);
}
