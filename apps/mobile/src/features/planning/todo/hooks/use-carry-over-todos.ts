import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { addDaysToDateKey } from '@src/shared/date/date-key';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { useQuery } from '@tanstack/react-query';

import { DailyCompletionPolicy } from '../domains/daily-completion.model';
import type { Todo } from '../domains/todo.model';
import { useGetCarryOverTodosQueryOptions } from '../queries/todo.queries';
import { carryOverDismissedDateStoredValue } from '../schemas/todo-carry-over-storage.schema';
import { useDayCompletion } from './use-day-completion';
import { useFeedDateKey } from './use-feed-params';

const NO_TODOS: readonly Todo[] = [];

interface CarryOverTodos {
  /** 권할 것이 없거나 오늘 이미 닫았으면 비어 있다 */
  carryOverTodos: readonly Todo[];
  dismissCarryOver: () => void;
}

/** 오늘을 볼 때 권할 어제 남은 할 일. 달력의 어제 칸에 남은 일이 있을 때만 어제 목록을 읽는다 */
export function useCarryOverTodos(): CarryOverTodos {
  const [date] = useFeedDateKey();
  const todayKey = useTodayKey();
  const accountId = useMyAccountId();
  const [dismissedDate, setDismissedDate] = useStoredValue(
    carryOverDismissedDateStoredValue,
    accountId,
  );
  const isOffered = date === todayKey && accountId != null && dismissedDate !== todayKey;
  const { completion } = useDayCompletion(addDaysToDateKey(todayKey, -1), {
    isEnabled: isOffered,
  });
  const hasRemaining =
    completion != null && 0 < DailyCompletionPolicy.getRemainingCount(completion);

  const { data: carryOverTodos = NO_TODOS } = useQuery({
    ...useGetCarryOverTodosQueryOptions(),
    enabled: isOffered && hasRemaining,
  });

  return {
    carryOverTodos: isOffered && hasRemaining ? carryOverTodos : NO_TODOS,
    dismissCarryOver: () => setDismissedDate(todayKey),
  };
}
