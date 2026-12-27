import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { CategoryHeaderPill } from '@src/features/planning/category/components/category-header-pill';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  ChatBubbleIcon,
  HStack,
  ICON_COUNT_BUTTON_ICON_SIZE,
  IconCountButton,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  Text,
  TodoIllustration,
  usePaneSizeClass,
  VStack,
} from '@src/shared/ui';
import { useSuspenseQueries, useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { Link } from 'expo-router';
import { type ComponentProps, type ReactNode, useState } from 'react';

import { SubTodoPolicy } from '../domains/sub-todo.model';
import { isFriendFeedUnavailableError } from '../domains/todo.error';
import type { Todo } from '../domains/todo.model';
import { useFeedDateKey, useFeedFriendId } from '../hooks/use-feed-params';
import { useOpenFeedTodoDetail } from '../hooks/use-open-feed-todo-detail';
import { selectTodoCategoryGroups, useGetFriendTodosQueryOptions } from '../queries/todo.queries';
import { formatTodoTime } from '../utils/todo-time.view-model';
import { TodoRow } from './todo-row';

/** Link.Menu는 감싼 컴포넌트를 버려 메뉴 동작을 요소가 아닌 값으로 받는다 */
export interface FriendTodoMenuAction extends Required<
  Pick<ComponentProps<typeof Link.MenuAction>, 'icon' | 'onPress'>
> {
  label: string;
}

interface FriendTodoListProps {
  /** 할 일 줄 오른쪽에 붙는 행동(콕 등). 친구·날짜 같은 화면 값은 부모가 한 번 읽어 담는다 */
  renderRowAction: (todo: Todo) => ReactNode;
  /** 길게 누른 메뉴의 열기 다음 동작(콕 등). 없으면 null */
  findMenuAction: (todo: Todo) => FriendTodoMenuAction | null;
  /** 친구에게 할 일이 없는 오늘 빈 화면에 붙는 행동(독촉 콕 등) */
  emptyAction: ReactNode;
}

/** 친구의 그날 할 일. route의 친구는 더는 친구가 아닌 사람일 수 있어, 피드가 친구임을 확인한 뒤에만 그린다 */
export function FriendTodoList(props: FriendTodoListProps) {
  const [friendId] = useFeedFriendId();

  if (friendId == null) {
    return null;
  }

  return <FriendTodoList.Contents friendId={friendId} {...props} />;
}

interface FriendTodoListContentsProps extends FriendTodoListProps {
  friendId: string;
}

function FriendTodoListContents({
  friendId,
  renderRowAction,
  findMenuAction,
  emptyAction,
}: FriendTodoListContentsProps) {
  // 행마다 route 훅을 부르면 URL이 바뀔 때마다 행 수만큼 params를 다시 파싱한다. 목록이 한 번 읽어 넘긴다
  const [dateKey] = useFeedDateKey();
  const openTodoDetail = useOpenFeedTodoDetail();
  const paneSizeClass = usePaneSizeClass();
  const [{ data: categoryGroups }] = useSuspenseQueries({
    queries: [
      {
        ...useGetFriendTodosQueryOptions({ friendUserId: friendId, date: dateKey }),
        select: selectTodoCategoryGroups,
      },
      useGetPreferenceQueryOptions(),
    ],
  });

  if (categoryGroups.length === 0) {
    return <FriendTodoList.Empty action={emptyAction} />;
  }

  return (
    <Box gap={16}>
      {categoryGroups.map((group) => (
        <VStack key={group.category.id} gap={8}>
          <CategoryHeaderPill
            label={group.category.name}
            color={group.category.color}
            className="self-start"
          />
          <Box>
            {group.todos.map((todo) => (
              <FriendTodoList.Item
                key={todo.id}
                todo={todo}
                isLinked={paneSizeClass === 'compact'}
                renderAction={renderRowAction}
                menuAction={findMenuAction(todo)}
                onOpenDetail={openTodoDetail}
              />
            ))}
          </Box>
        </VStack>
      ))}
    </Box>
  );
}
FriendTodoList.Contents = FriendTodoListContents;

interface FriendTodoListItemProps {
  todo: Todo;
  /** 접힌 화면에서만 Link다. 펼친 화면은 같은 화면의 칸을 바꿔 미리볼 상세 화면이 없다 */
  isLinked: boolean;
  renderAction: (todo: Todo) => ReactNode;
  menuAction: FriendTodoMenuAction | null;
  onOpenDetail: (todoId: number) => void;
}

function FriendTodoListItem({
  todo,
  isLinked,
  renderAction,
  menuAction,
  onOpenDetail,
}: FriendTodoListItemProps) {
  const { t } = useTranslation('todo');
  const selectTodo = useSingleTap(onOpenDetail);
  // 접거나 펴기 전에는 서브투두 유무를 따른다. 처음 값으로만 두면 나중에 생긴 서브투두가 접힌 채 남는다
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);
  const isExpanded = userExpanded ?? SubTodoPolicy.hasSubTodos(todo.subTodos);
  const subTodoStats = SubTodoPolicy.getSubTodoStats(todo.subTodos);
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const dateFormatContext = useDateFormatContext();
  const formattedTime = formatTodoTime(todo, preference.timeFormat, dateFormatContext);
  const shouldShowTime = formattedTime != null;

  const openComments = () => selectTodo(todo.id);
  const hasSubTodos = SubTodoPolicy.hasSubTodos(todo.subTodos);

  return (
    <FriendTodoList.Link
      todo={todo}
      isLinked={isLinked}
      isTapOpening={!hasSubTodos}
      menuAction={menuAction}
      onOpen={openComments}
    >
      <TodoRow
        left={<TodoRow.Checkbox isSelected={todo.completed} />}
        top={<TodoRow.Label isCompleted={todo.completed}>{todo.title}</TodoRow.Label>}
        middle={
          shouldShowTime && (
            <Text size="e1" color="muted">
              {formattedTime}
            </Text>
          )
        }
        bottom={
          SubTodoPolicy.hasSubTodos(todo.subTodos) && (
            <TodoRow.Progress value={subTodoStats.completed} total={subTodoStats.total} />
          )
        }
        right={
          <HStack gap={4} align="center">
            <IconCountButton
              className="min-h-0"
              icon={
                <ChatBubbleIcon
                  width={ICON_COUNT_BUTTON_ICON_SIZE}
                  height={ICON_COUNT_BUTTON_ICON_SIZE}
                  colorClassName="text-gray-6"
                />
              }
              count={todo.commentCount}
              onPress={openComments}
              accessibilityRole="button"
              accessibilityLabel={t('detail.open')}
            />
            {renderAction(todo)}
          </HStack>
        }
        onPress={hasSubTodos ? () => setUserExpanded(!isExpanded) : undefined}
      >
        {isExpanded && (
          <VStack className="ml-9 border-l border-gray-2 pl-4" gap={0}>
            {todo.subTodos.map((subTodo) => (
              <TodoRow
                key={subTodo.id}
                left={<TodoRow.Checkbox isSelected={subTodo.completed} />}
                top={<TodoRow.Label isCompleted={subTodo.completed}>{subTodo.title}</TodoRow.Label>}
              />
            ))}
          </VStack>
        )}
      </TodoRow>
    </FriendTodoList.Link>
  );
}
FriendTodoList.Item = FriendTodoListItem;

interface FriendTodoListLinkProps {
  todo: Todo;
  isLinked: boolean;
  /** 하위 항목이 없는 행은 탭으로 상세를 연다. 하위 항목이 있으면 탭은 펼치기다 */
  isTapOpening: boolean;
  menuAction: FriendTodoMenuAction | null;
  onOpen: () => void;
  children: ReactNode;
}

/** 탭 이동은 메뉴·댓글 버튼과 같은 `onOpen`(연타 막기)이 맡고 Link는 미리보기를 눌러 가는 이동만 맡는다 */
function FriendTodoListLink({
  todo,
  isLinked,
  isTapOpening,
  menuAction,
  onOpen,
  children,
}: FriendTodoListLinkProps) {
  const { t } = useTranslation('todo');

  if (!isLinked) {
    return children;
  }

  return (
    <Link
      href={{ pathname: '/todo/[todoId]', params: { todoId: todo.id } }}
      asChild
      onPress={(event) => {
        event.preventDefault();
        if (isTapOpening) {
          onOpen();
        }
      }}
    >
      <Link.Trigger>{children}</Link.Trigger>
      <Link.Preview />
      <Link.Menu>
        <Link.MenuAction icon="text.bubble" onPress={onOpen}>
          {t('detail.open')}
        </Link.MenuAction>
        {menuAction != null && (
          <Link.MenuAction icon={menuAction.icon} onPress={menuAction.onPress}>
            {menuAction.label}
          </Link.MenuAction>
        )}
      </Link.Menu>
    </Link>
  );
}
FriendTodoList.Link = FriendTodoListLink;

function FriendTodoListLoading() {
  return (
    <VStack gap={8}>
      <CategoryHeaderPill.Loading className="self-start" />
      <Box>
        {range(3).map((index) => (
          <TodoRow.Loading key={index} />
        ))}
      </Box>
    </VStack>
  );
}
FriendTodoList.Loading = FriendTodoListLoading;

function FriendTodoListError({ error, reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['todo', 'common']);
  const [_friendId, selectFriend] = useFeedFriendId();

  if (isFriendFeedUnavailableError(error)) {
    return (
      <HStack flex={1} justify="center" align="center">
        <Result
          testID="friend-feed-unavailable"
          icon={<TodoIllustration />}
          title={t('todo:friendTodo.unavailableTitle')}
          description={t('todo:friendTodo.unavailableDescription')}
          button={
            <Result.Button onPress={() => selectFriend(undefined)}>
              {t('todo:friendTodo.backToMyFeed')}
            </Result.Button>
          }
        />
      </HStack>
    );
  }

  return (
    <HStack flex={1} justify="center" align="center">
      <QueryErrorFallback title={t('todo:list.loadError')} reset={reset} />
    </HStack>
  );
}
FriendTodoList.Error = FriendTodoListError;

function FriendTodoListEmpty({ action }: { action: ReactNode }) {
  const { t } = useTranslation('todo');
  const [selectedDateKey] = useFeedDateKey();
  const isToday = selectedDateKey === useTodayKey();

  return (
    <HStack flex={1} justify="center" align="center">
      <Result
        icon={<TodoIllustration />}
        title={t('friendTodo.emptyTitle')}
        description={isToday ? t('friendTodo.emptyDescription') : undefined}
        button={isToday ? action : undefined}
      />
    </HStack>
  );
}
FriendTodoList.Empty = FriendTodoListEmpty;
