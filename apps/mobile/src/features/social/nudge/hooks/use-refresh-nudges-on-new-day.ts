import { refreshFriendTodos } from '@src/features/planning/todo/queries/todo-cache';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { invalidateRemindNudgeLists } from '../queries/todo-nudge-cache';

/** 날이 바뀌면 콕을 찌를 수 있는 할 일과 사람이 함께 바뀐다. 친구의 하루와 콕 상태를 싣는 목록을 다시 받는다 */
export function useRefreshNudgesOnNewDay() {
  const queryClient = useQueryClient();
  const todayKey = useTodayKey();
  const refreshedKeyRef = useRef(todayKey);

  useEffect(() => {
    if (refreshedKeyRef.current === todayKey) {
      return;
    }
    refreshedKeyRef.current = todayKey;
    refreshFriendTodos(queryClient);
    invalidateRemindNudgeLists(queryClient);
  }, [queryClient, todayKey]);
}
