import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { useTrack } from '@src/shared/analytics';
import type { DateKey } from '@src/shared/date/date-key';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  HStack,
  IconButton,
  InfiniteList,
  MoreIcon,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  SearchIllustration,
  Text,
  ScreenCenter,
} from '@src/shared/ui';
import { useMutation, useSuspenseInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { compact, noop, range } from 'es-toolkit';
import { Link, useRouter } from 'expo-router';
import { useDeferredValue } from 'react';
import { type AccessibilityActionEvent, ScrollView } from 'react-native';
import { match } from 'ts-pattern';

import {
  TODO_SEARCH_CONTENT_STYLE,
  TODO_SEARCH_EMPTY_CONTENT_STYLE,
  TODO_SEARCH_SCROLL_PROPS,
} from '../constants/todo-search.constants';
import { type Todo, TodoPolicy } from '../domains/todo.model';
import { useIsTodoHighlighted } from '../hooks/use-is-todo-highlighted';
import { useTodoSearchHistory } from '../hooks/use-todo-search-history';
import { useToggleTodoWithReviewMutationOptions } from '../hooks/use-toggle-todo-with-review-mutation-options';
import { getOptimisticListDate } from '../queries/todo-cache';
import { useGetTodoSearchInfiniteQueryOptions } from '../queries/todo-search.queries';
import { formatTodoPeriod } from '../utils/todo-period.view-model';
import { splitTitleBySearchTerm } from '../utils/todo-search-highlight.view-model';
import { formatTodoTime } from '../utils/todo-time.view-model';
import { TODO_ROW_ACCESSIBILITY_ACTION, TodoRow } from './todo-row';

interface TodoSearchListProps {
  term: string;
}

/** 제목에 검색어가 있는 내 할 일 */
export function TodoSearchList({ term }: TodoSearchListProps) {
  // 새 검색어를 받는 동안 앞 결과를 그대로 두어 깜박이지 않는다
  const loadedTerm = useDeferredValue(term);
  const todayKey = useTodayKey();
  const router = useRouter();
  const search = useSuspenseInfiniteQuery(
    useGetTodoSearchInfiniteQueryOptions({ term: loadedTerm }),
  );
  const [_terms, { addTerm }] = useTodoSearchHistory();
  const { trackEvent } = useTrack();

  const openTodoDetail = useSingleTap((todoId: number) => {
    addTerm(loadedTerm);
    trackEvent('todo_search_result_tapped', { result_count: search.data.length });
    router.push({ pathname: '/todo/[todoId]', params: { todoId } });
  });

  return (
    <InfiniteList
      {...TODO_SEARCH_SCROLL_PROPS}
      contentContainerStyle={
        search.data.length === 0 ? TODO_SEARCH_EMPTY_CONTENT_STYLE : TODO_SEARCH_CONTENT_STYLE
      }
      data={search.data}
      keyExtractor={(todo) => String(todo.id)}
      renderItem={({ item: todo }) => (
        // 목록이 줄을 재활용해도 처리 중 상태가 다른 할 일로 넘어가지 않게 할 일마다 새로 만든다
        <TodoSearchList.Item
          key={todo.id}
          todo={todo}
          term={loadedTerm}
          todayKey={todayKey}
          onOpenDetail={openTodoDetail}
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
  onOpenDetail: (todoId: number) => void;
}

function TodoSearchListItem({ todo, term, todayKey, onOpenDetail }: TodoSearchListItemProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const dateFormatContext = useDateFormatContext();
  const router = useRouter();
  const push = useSingleTap(router.push);
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const isHighlighted = useIsTodoHighlighted(todo.id);
  const toggleTodo = useMutation(useToggleTodoWithReviewMutationOptions());

  const date = getOptimisticListDate(todo, todayKey);
  const summary = compact([
    formatTodoPeriod(todo, todayKey, dateFormatContext),
    formatTodoTime(todo, preference.timeFormat, dateFormatContext),
    todo.category.name,
  ]).join(' · ');

  const openDetail = () => onOpenDetail(todo.id);

  const openActions = () =>
    push({ pathname: '/todo/[todoId]/actions', params: { todoId: todo.id, date } });

  const toggleCompleted = () =>
    toggleTodo.mutate({ todoId: todo.id, body: { completed: !todo.completed }, date });

  /** 행이 하나의 접근성 요소로 읽히므로 안쪽 체크박스·더보기를 VoiceOver/TalkBack 동작으로 제공한다 */
  const handleAccessibilityAction = (event: AccessibilityActionEvent) =>
    match(event.nativeEvent.actionName)
      .with(TODO_ROW_ACCESSIBILITY_ACTION.toggleCompleted, toggleCompleted)
      .with(TODO_ROW_ACCESSIBILITY_ACTION.more, openActions)
      .otherwise(noop);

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
          accessibilityActions={[
            {
              name: TODO_ROW_ACCESSIBILITY_ACTION.toggleCompleted,
              label: t(todo.completed ? 'actions.uncomplete' : 'actions.complete'),
            },
            { name: TODO_ROW_ACCESSIBILITY_ACTION.more, label: t('actions.more') },
          ]}
          onAccessibilityAction={handleAccessibilityAction}
          isHighlighted={isHighlighted}
          left={
            <TodoRow.Checkbox
              testID={`todo-checkbox-${todo.id}`}
              priority={todo.priority}
              accessibilityLabel={todo.title}
              isSelected={todo.completed}
              onSelectedChange={toggleCompleted}
              isDisabled={toggleTodo.isPending}
            />
          }
          top={
            <TodoRow.TitleLine
              label={
                <HStack className="flex-1" align="start" gap={6}>
                  <TodoRow.Priority priority={todo.priority} isCompleted={todo.completed} />
                  <TodoRow.Label isCompleted={todo.completed} className="flex-1">
                    <TodoSearchList.Title title={todo.title} term={term} />
                  </TodoRow.Label>
                </HStack>
              }
              isPrivate={TodoPolicy.isPrivateTodo(todo)}
            />
          }
          middle={
            <Text size="e1" shade={6}>
              {summary}
            </Text>
          }
          right={
            <IconButton
              accessibilityLabel={t('actions.more')}
              icon={
                <MoreIcon
                  width={fontScaledSize(20)}
                  height={fontScaledSize(20)}
                  colorClassName="text-gray-5"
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
      <ScreenCenter>
        <QueryErrorFallback title={t('loadError')} reset={reset} />
      </ScreenCenter>
    </ScrollView>
  );
}
TodoSearchList.Error = TodoSearchListError;

function TodoSearchListEmpty({ term }: { term: string }) {
  const { t } = useTranslation('todoSearch');

  return (
    <ScreenCenter>
      <Result
        icon={<SearchIllustration />}
        title={t('empty.title', { term })}
        description={t('empty.description')}
      />
    </ScreenCenter>
  );
}
TodoSearchList.Empty = TodoSearchListEmpty;

/** 찾은 글에 옅은 주황 바탕을 깐다. 주황 글자는 흰 면에서 대비가 모자란다. 값만 받아 새 기능 소개의 예시 장면도 같은 표시를 쓴다 */
function TodoSearchListTitle({ title, term }: { title: string; term: string }) {
  return splitTitleBySearchTerm(title, term).map(({ text, isMatch }, index) =>
    isMatch ? (
      // 같은 글이 되풀이될 수 있고 순서가 바뀌지 않아 자리를 key로 쓴다
      <Text key={index} size="b3" weight="medium" className="bg-main/20">
        {text}
      </Text>
    ) : (
      text
    ),
  );
}
TodoSearchList.Title = TodoSearchListTitle;
