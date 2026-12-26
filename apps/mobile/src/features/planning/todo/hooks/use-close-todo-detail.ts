import { useGoBack } from '@src/shared/hooks/use-go-back';
import { usePathname } from 'expo-router';

import { useFeedSelectedTodoId } from './use-feed-params';

/** 상세를 닫는다. 펼친 피드의 옆 칸이면 고른 할 일을 풀고, 상세 화면이면 뒤로 간다. 여는 쪽은 `useOpenFeedTodoDetail`이다 */
export function useCloseTodoDetail() {
  const pathname = usePathname();
  const [, setSelectedTodoId] = useFeedSelectedTodoId();
  const goBack = useGoBack({ fallbackHref: '/feed' });

  return pathname === '/feed' ? () => setSelectedTodoId(undefined) : goBack;
}
