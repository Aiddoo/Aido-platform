import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { usePaneSizeClass } from '@src/shared/ui';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';

import { feedParamsSchema } from '../schemas/feed-params.schema';
import { useFeedSelectedTodoId } from './use-feed-params';

export function useOpenSelectedTodoWhenCompact() {
  const [{ sort, comment }] = useRouteParams(feedParamsSchema);
  const [todoId, setSelectedTodoId] = useFeedSelectedTodoId();
  const isFocused = useIsFocused();
  const isCompact = usePaneSizeClass() === 'compact';
  const router = useRouter();

  const openTodo = useEffectEvent((selectedTodoId: number) => {
    // 뒤로 올 때 다시 열리지 않도록 상세로 옮기기 전에 선택을 지운다.
    setSelectedTodoId(undefined);
    router.push({ pathname: '/todo/[todoId]', params: { todoId: selectedTodoId, sort, comment } });
  });

  useEffect(() => {
    if (isFocused && isCompact && todoId != null) {
      openTodo(todoId);
    }
  }, [isFocused, isCompact, todoId]);
}
