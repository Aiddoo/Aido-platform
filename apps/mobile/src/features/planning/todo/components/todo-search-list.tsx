import type { Preference } from '@src/features/identity/preference/domains/preference.model';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { useTrack } from '@src/shared/analytics';
import type { DateKey } from '@src/shared/date/date-key';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  Button,
  HStack,
  IconButton,
  InfiniteList,
  MoreIcon,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  Text,
} from '@src/shared/ui';
import { getAccessibilityActionProps } from '@src/shared/utils/accessibility-actions';
import { useMutation, useSuspenseInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { compact, range } from 'es-toolkit';
import { Link, useRouter } from 'expo-router';
import { useDeferredValue } from 'react';
import { ScrollView } from 'react-native';

import {
  TODO_SEARCH_CONTENT_STYLE,
  TODO_SEARCH_EMPTY_CONTENT_STYLE,
  TODO_SEARCH_SCROLL_PROPS,
} from '../constants/todo-search.constants';
import type { TodoSearch } from '../domains/todo-search.model';
import { type Todo, TodoPolicy } from '../domains/todo.model';
import { useIsTodoHighlighted } from '../hooks/use-is-todo-highlighted';
import { useTodoSearchHistory } from '../hooks/use-todo-search-history';
import { useToggleTodoWithReviewMutationOptions } from '../hooks/use-toggle-todo-with-review-mutation-options';
import { getOptimisticListDate } from '../queries/todo-cache';
import { useGetTodoSearchInfiniteQueryOptions } from '../queries/todo-search.queries';
import { formatTodoPeriod } from '../utils/todo-period.view-model';
import { getTodoRowLabel } from '../utils/todo-row.view-model';
import { splitTitleBySearchTerm } from '../utils/todo-search-highlight.view-model';
import { formatTodoTime } from '../utils/todo-time.view-model';
import { TODO_ROW_ACCESSIBILITY_ACTION, TodoRow } from './todo-row';

const MORE_ICON_SIZE = 20;

type TodoSearchListProps = TodoSearch;

/** 제목에 검색어가 있는 내 할 일. 순서는 서버가 정렬한다 */
export function TodoSearchList({ term, sort }: TodoSearchListProps) {
  // 새 검색어나 순서의 결과를 받는 동안 앞 결과를 그대로 두어 깜박이지 않는다
  const loadedTerm = useDeferredValue(term);
  const loadedSort = useDeferredValue(sort);
  const todayKey = useTodayKey();
  const router = useRouter();
  const push = useSingleTap(router.push);
  const search = useSuspenseInfiniteQuery(
    useGetTodoSearchInfiniteQueryOptions({ term: loadedTerm, sort: loadedSort }),
  );
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const [_terms, { addTerm }] = useTodoSearchHistory();
  const { trackEvent } = useTrack();

  const openDetail = useSingleTap((todoId: number) => {
    addTerm(loadedTerm);
    trackEvent('todo_search_result_tapped', { result_count: search.data.length });
    router.push({ pathname: '/todo/[todoId]', params: { todoId } });
  });

  const openActions = (todo: Todo) =>
    push({
      pathname: '/todo/[todoId]/actions',
      params: { todoId: todo.id, date: getOptimisticListDate(todo, todayKey) },
    });

  return (
    <InfiniteList
      // 다른 검색이면 새 목록이라 맨 위부터 보인다
      key={`${loadedSort}:${loadedTerm}`}
      {...TODO_SEARCH_SCROLL_PROPS}
      contentContainerStyle={
        search.data.length === 0 ? TODO_SEARCH_EMPTY_CONTENT_STYLE : TODO_SEARCH_CONTENT_STYLE
      }
      data={search.data}
      keyExtractor={(todo) => String(todo.id)}
      renderItem={({ item: todo }) => (
        <TodoSearchList.Item
          todo={todo}
          term={loadedTerm}
          todayKey={todayKey}
          timeFormat={preference.timeFormat}
          onOpenDetail={openDetail}
          onOpenActions={openActions}
        />
      )}
      ListEmptyComponent={<TodoSearchList.Empty term={loadedTerm} />}
      hasNextPage={search.hasNextPage}
      isFetchingNextPage={search.isFetchingNextPage}
      isFetchNextPageError={search.isFetchNextPageError}
      fetchNextPage={search.fetchNextPage}
    />
  );
}

interface TodoSearchListItemProps {
  todo: Todo;
  term: string;
  todayKey: DateKey;
  timeFormat: Preference['timeFormat'];
  onOpenDetail: (todoId: number) => void;
  onOpenActions: (todo: Todo) => void;
}

/** 할 일 화면과 같은 줄. 여러 날짜가 섞여 있어 둘째 줄이 날짜로 시작한다 */
function TodoSearchListItem({
  todo,
  term,
  todayKey,
  timeFormat,
  onOpenDetail,
  onOpenActions,
}: TodoSearchListItemProps) {
  const { t, i18n } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const dateFormatContext = useDateFormatContext();
  const isHighlighted = useIsTodoHighlighted(todo.id);
  const toggleTodo = useMutation(useToggleTodoWithReviewMutationOptions());
  // 목록이 줄을 재활용해도 앞 할 일의 처리 중이 이 할 일로 넘어오지 않는다
  const isToggling = toggleTodo.isPending && toggleTodo.variables.todoId === todo.id;

  const period = formatTodoPeriod(todo, todayKey, dateFormatContext);
  const timeLabel = formatTodoTime(todo, timeFormat, dateFormatContext);
  const openDetail = () => onOpenDetail(todo.id);
  const openActions = () => onOpenActions(todo);
  const toggleCompleted = () =>
    toggleTodo.mutate({
      todoId: todo.id,
      body: { completed: !todo.completed },
      date: getOptimisticListDate(todo, todayKey),
    });

  return (
    <Link
      href={{ pathname: '/todo/[todoId]', params: { todoId: todo.id } }}
      asChild
      // 탭 이동은 연타를 막는 `openDetail`이 맡고 Link는 미리보기를 눌러 가는 이동만 맡는다
      onPress={(event) => {
        event.preventDefault();
        openDetail();
      }}
    >
      <Link.Trigger>
        <TodoRow
          testID={`todo-search-result-${todo.id}`}
          accessibilityLabel={compact([
            getTodoRowLabel(todo, { timeLabel, isReminderSilent: false, language: i18n.language }),
            period,
            todo.category.name,
          ]).join(', ')}
          // 행이 하나의 접근성 요소로 읽히므로 안쪽 체크박스·더보기를 VoiceOver/TalkBack 동작으로 제공한다
          {...getAccessibilityActionProps([
            {
              name: TODO_ROW_ACCESSIBILITY_ACTION.toggleCompleted,
              label: t(todo.completed ? 'actions.uncomplete' : 'actions.complete'),
              onAction: toggleCompleted,
            },
            {
              name: TODO_ROW_ACCESSIBILITY_ACTION.more,
              label: t('actions.more'),
              onAction: openActions,
            },
          ])}
          isHighlighted={isHighlighted}
          left={
            <TodoRow.Checkbox
              // 도장이 할 일마다 새로 그려져야 재활용한 줄에서 찍는 움직임이 나오지 않는다
              key={todo.id}
              testID={`todo-checkbox-${todo.id}`}
              priority={todo.priority}
              color={todo.category.color}
              accessibilityLabel={todo.title}
              isSelected={todo.completed}
              onSelectedChange={toggleCompleted}
              isDisabled={isToggling}
            />
          }
          contents={
            <>
              <TodoRow.TitleLine
                label={
                  <TodoRow.Label isCompleted={todo.completed} className="flex-1">
                    <TodoSearchList.Title title={todo.title} term={term} />
                  </TodoRow.Label>
                }
                isPrivate={TodoPolicy.isPrivateTodo(todo)}
              />
              <HStack gap={8} align="center" className="flex-wrap">
                <TodoRow.Priority priority={todo.priority} isCompleted={todo.completed} />
                <Text size="b4" color="muted" className="shrink tabular-nums">
                  {compact([period, timeLabel, todo.category.name]).join(' · ')}
                </Text>
              </HStack>
            </>
          }
          right={
            <IconButton
              accessibilityLabel={t('actions.more')}
              icon={
                <MoreIcon
                  width={fontScaledSize(MORE_ICON_SIZE)}
                  height={fontScaledSize(MORE_ICON_SIZE)}
                  colorClassName="text-muted"
                />
              }
              onPress={openActions}
              testID={`todo-more-${todo.id}`}
            />
          }
        />
      </Link.Trigger>
      <Link.Preview />
      <Link.Menu>
        <Link.MenuAction icon="text.bubble" onPress={openDetail}>
          {t('detail.open')}
        </Link.MenuAction>
        <Link.MenuAction icon="ellipsis" onPress={openActions}>
          {t('actions.more')}
        </Link.MenuAction>
      </Link.Menu>
    </Link>
  );
}
TodoSearchList.Item = TodoSearchListItem;

function TodoSearchListLoading() {
  return (
    <ScrollView
      className="flex-1"
      {...TODO_SEARCH_SCROLL_PROPS}
      contentContainerStyle={TODO_SEARCH_CONTENT_STYLE}
    >
      {range(6).map((index) => (
        <TodoRow.Loading key={index} />
      ))}
    </ScrollView>
  );
}
TodoSearchList.Loading = TodoSearchListLoading;

function TodoSearchListError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('todoSearch');

  return (
    <ScrollView
      className="flex-1"
      {...TODO_SEARCH_SCROLL_PROPS}
      contentContainerStyle={TODO_SEARCH_EMPTY_CONTENT_STYLE}
    >
      <QueryErrorFallback placement="inline" title={t('loadError')} reset={reset} />
    </ScrollView>
  );
}
TodoSearchList.Error = TodoSearchListError;

/** 찾는 말은 대개 적으려던 말이라 그대로 새 할 일의 제목으로 넘긴다 */
function TodoSearchListEmpty({ term }: { term: string }) {
  const { t } = useTranslation('todoSearch');
  const todayKey = useTodayKey();
  const router = useRouter();
  const push = useSingleTap(router.push);

  return (
    <Result
      placement="inline"
      pose="disconnected"
      title={t('empty.title', { term })}
      button={
        <Button
          onPress={() => push({ pathname: '/todo/new', params: { date: todayKey, title: term } })}
        >
          {t('empty.create')}
        </Button>
      }
    />
  );
}
TodoSearchList.Empty = TodoSearchListEmpty;

/** 찾은 글에 옅은 주황 바탕을 깐다. 값만 받아 새 기능 소개의 예시 장면도 같은 표시를 쓴다 */
function TodoSearchListTitle({ title, term }: { title: string; term: string }) {
  return splitTitleBySearchTerm(title, term).map(({ text, isMatch }, index) =>
    isMatch ? (
      // 같은 글이 되풀이될 수 있고 순서가 바뀌지 않아 자리를 key로 쓴다
      <Text key={index} size="b2" weight="bold" color="accent" className="bg-accent-soft">
        {text}
      </Text>
    ) : (
      text
    ),
  );
}
TodoSearchList.Title = TodoSearchListTitle;
