import { TODO_COMMENT_SORT, type TodoCommentSort } from '@aido/api/vocabulary';
import { useTodoId } from '@src/features/planning/todo/hooks/use-todo-params';
import { selectCommentCount } from '@src/features/planning/todo/queries/todo-details.queries';
import { useGetTodoDetailsQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import { useTrack } from '@src/shared/analytics';
import { useTranslation } from '@src/shared/i18n';
import { useLanguage } from '@src/shared/providers/language-provider';
import { HStack, SortMenu, Text, TextSkeleton } from '@src/shared/ui';
import { formatCompactCount } from '@src/shared/utils/number-format';
import { useMutation, useQuery } from '@tanstack/react-query';

import { useTodoCommentSort } from '../hooks/use-todo-comment-params';
import { usePrefetchTodoCommentThreadsMutationOptions } from '../queries/todo-comment.mutations';

/** 댓글 수와 정렬. 상세를 기다리지 않아 받는 동안에도 같은 자리에 그린다. 댓글이 없으면 정렬할 것이 없다 */
export function TodoCommentToolbar() {
  const { t } = useTranslation('todoComment');
  const { resolvedLanguage } = useLanguage();
  const [todoId] = useTodoId();
  const { data: commentCount, isPending } = useQuery({
    ...useGetTodoDetailsQueryOptions({ todoId }),
    select: selectCommentCount,
  });

  return (
    <HStack justify="between" align="center" gap={12} className="min-h-13 px-4 py-1">
      <HStack gap={4} align="center" className="shrink">
        <Text size="b1" weight="bold" accessibilityRole="header">
          {t('list.heading')}
        </Text>
        {isPending && <TextSkeleton size="b1" className="w-4" />}
        {commentCount != null && (
          <Text
            size="b1"
            weight="bold"
            color="muted"
            className="tabular-nums"
            testID="todo-comment-count"
          >
            {formatCompactCount(commentCount, resolvedLanguage)}
          </Text>
        )}
      </HStack>
      {commentCount !== 0 && <CommentSortMenu />}
    </HStack>
  );
}

/** 새 정렬의 첫 페이지를 먼저 받아 두고 바꿔 앞 목록이 남아 있다가 한 번에 바뀐다 */
function CommentSortMenu() {
  const { t } = useTranslation('todoComment');
  const { trackEvent } = useTrack();
  const [todoId] = useTodoId();
  const [sort, setSort] = useTodoCommentSort();
  // useIsFetching은 지금 정렬 목록의 배경 재조회에도 켜져 정렬 버튼이 꺼진다. 고른 정렬을 받는 동안만 켠다
  const { mutate: prefetchThreads, isPending } = useMutation(
    usePrefetchTodoCommentThreadsMutationOptions({ todoId }),
  );

  const changeSort = (next: TodoCommentSort) =>
    // mutate의 onSettled는 화면이 내려간 뒤에는 불리지 않는다
    prefetchThreads(next, {
      onSettled: () => {
        setSort(next);
        trackEvent('todo_comment_sorted', { todo_id: todoId, sort: next });
      },
    });

  return (
    <SortMenu
      value={sort}
      onChange={changeSort}
      options={[
        { value: TODO_COMMENT_SORT.LATEST, label: t('sort.latest') },
        { value: TODO_COMMENT_SORT.POPULAR, label: t('sort.popular') },
      ]}
      getAccessibilityLabel={(label) => t('sort.label', { value: label })}
      isPending={isPending}
    />
  );
}
