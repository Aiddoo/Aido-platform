import { ReorderCoachmark } from '@src/features/device/coachmark/components/reorder-coachmark';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { canReorderItems } from '@src/shared/domains/reorderable-list.model';
import { useTranslation } from '@src/shared/i18n';
import { Box, QueryErrorFallback, type QueryErrorFallbackProps, VStack } from '@src/shared/ui';
import { useQuery, useSuspenseQueries } from '@tanstack/react-query';
import { noop } from 'es-toolkit';

import { DailyCompletionPolicy } from '../domains/daily-completion.model';
import { TodoListPolicy } from '../domains/todo-list.model';
import { useDayCompletion } from '../hooks/use-day-completion';
import { useFeedDateKey } from '../hooks/use-feed-params';
import { PushOffProvider } from '../hooks/use-is-push-off';
import { useGetTodosByDateQueryOptions } from '../queries/todo.queries';
import { getInitialRowCounts, getLoadingRowCount } from '../utils/todo-group.view-model';
import { TodoGroup } from './todo-group';

const GROUP_GAP = 12;
/** 카테고리를 아직 모를 때 자리를 잡는 묶음과 줄 */
const UNKNOWN_GROUP_ROW_COUNTS = [2, 1, 2] as const;
/** 카테고리만 먼저 받았을 때 자리를 잡는 줄 */
const UNKNOWN_ROW_COUNT = 1;

interface TodoListProps {
  /** 알림 권한은 위층 기능이라 화면이 넘긴다. 켜져 있으면 시간 옆 종 꺼짐을 그리지 않는다 */
  isPushOff?: boolean;
  /** 줄을 집어 든 동안 화면이 당겨서 새로고침을 끈다 */
  onRowHeldChange?: (isHeld: boolean) => void;
}

export function TodoList({ isPushOff = false, onRowHeldChange = noop }: TodoListProps) {
  const [date] = useFeedDateKey();

  const { categoryGroups, isDayCut } = useSuspenseQueries({
    queries: [useGetTodoCategoriesQueryOptions(), useGetTodosByDateQueryOptions({ date })],
    combine: ([categories, todosByDate]) => ({
      categoryGroups: TodoListPolicy.groupByCategories(
        todosByDate.data,
        categories.data.categories,
      ),
      isDayCut: todosByDate.data.hasNext,
    }),
  });
  // 끝까지 읽지 못한 날은 목록으로 세면 틀려 서버가 센 수를 쓴다
  const { completion } = useDayCompletion(date, { isEnabled: isDayCut });
  const serverCounts = isDayCut ? completion : null;

  const initialRowCounts = getInitialRowCounts(categoryGroups.map((group) => group.todos.length));
  const canReorderTodos = categoryGroups.some((group) => canReorderItems(group.todos.length));

  return (
    <PushOffProvider isPushOff={isPushOff}>
      <VStack gap={GROUP_GAP}>
        {categoryGroups.map((group, index) => (
          <TodoGroup
            key={group.category.id}
            group={group}
            serverCount={
              serverCounts == null
                ? null
                : DailyCompletionPolicy.findCategory(serverCounts, group.category.id)
            }
            date={date}
            initialRowCount={initialRowCounts[index] ?? 0}
            onRowHeldChange={onRowHeldChange}
          />
        ))}
        {/* 목록 위에 나타나면 행이 통째로 밀려 누르려던 곳이 움직인다. 나타나고 닫혀도 행은 그 자리다 */}
        {canReorderTodos && (
          <Box className="px-4">
            <ReorderCoachmark kind="todo" />
          </Box>
        )}
      </VStack>
    </PushOffProvider>
  );
}

/** 카테고리와 그날의 개수를 이미 알면 그 이름과 줄 수로 자리를 잡아, 할 일을 받은 뒤에도 아래가 밀리지 않는다 */
function TodoListLoading() {
  const [date] = useFeedDateKey();
  const { completion, isLoaded } = useDayCompletion(date);
  const { data: categories } = useQuery({
    ...useGetTodoCategoriesQueryOptions(),
    throwOnError: false,
  });

  return (
    <VStack gap={GROUP_GAP}>
      {categories == null
        ? UNKNOWN_GROUP_ROW_COUNTS.map((rowCount, index) => (
            <TodoGroup.Loading key={index} rowCount={rowCount} />
          ))
        : categories.categories.map((category) => (
            <TodoGroup.Loading
              key={category.id}
              category={category}
              rowCount={isLoaded ? getLoadingRowCount(category.id, completion) : UNKNOWN_ROW_COUNT}
            />
          ))}
    </VStack>
  );
}
TodoList.Loading = TodoListLoading;

function TodoListError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['todo', 'common']);

  return <QueryErrorFallback placement="inline" title={t('list.loadError')} reset={reset} />;
}
TodoList.Error = TodoListError;
