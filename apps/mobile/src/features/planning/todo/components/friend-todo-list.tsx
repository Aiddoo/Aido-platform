import type { Preference } from '@src/features/identity/preference/domains/preference.model';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { CategoryHeaderPill } from '@src/features/planning/category/components/category-header-pill';
import {
  NudgeAvailabilityPolicy,
  type NudgeAvailabilityState,
} from '@src/shared/domains/nudge-availability.model';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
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
  usePaneSizeClass,
  VStack,
  Button,
} from '@src/shared/ui';
import { useSuspenseQueries } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { Link } from 'expo-router';
import { type ReactNode, useState } from 'react';

import type { FriendTodo } from '../domains/friend-todo.model';
import { SubTodoPolicy } from '../domains/sub-todo.model';
import { isFriendFeedUnavailableError } from '../domains/todo.error';
import { useFeedDateKey, useFeedFriendId } from '../hooks/use-feed-params';
import { useOpenFeedTodoDetail } from '../hooks/use-open-feed-todo-detail';
import { selectFriendTodoGroups, useGetFriendTodosQueryOptions } from '../queries/todo.queries';
import { formatTodoTime } from '../utils/todo-time.view-model';
import { TodoRow } from './todo-row';

interface FriendTodoListProps {
  /** 피드가 친구임을 확인한 사람. route의 friendId는 더는 친구가 아닌 사람일 수 있다 */
  friend: { id: string };
  /** 길게 누른 메뉴에서 콕을 고르면 부른다. 찌를 수 있는 할 일에만 그 메뉴가 있다 */
  onNudge: (todo: FriendTodo) => void;
  /** 친구에게 할 일이 없는 오늘 빈 화면에 붙는 행동(독촉 콕 등) */
  emptyAction: ReactNode;
  /** 줄 끝의 콕 자리. 콕은 위층 기능이라 화면이 그린다 */
  children: (todo: FriendTodo, nudgeState: NudgeAvailabilityState) => ReactNode;
}

/** 친구의 그날 할 일 */
export function FriendTodoList({ friend, onNudge, emptyAction, children }: FriendTodoListProps) {
  // 행마다 route 훅을 부르면 URL이 바뀔 때마다 행 수만큼 params를 다시 파싱한다. 목록이 한 번 읽어 넘긴다
  const [dateKey] = useFeedDateKey();
  const openTodoDetail = useOpenFeedTodoDetail();
  const paneSizeClass = usePaneSizeClass();
  const now = useMinuteNow();
  const [{ data: categoryGroups }, { data: preference }] = useSuspenseQueries({
    queries: [
      {
        ...useGetFriendTodosQueryOptions({ friendUserId: friend.id, date: dateKey }),
        select: selectFriendTodoGroups,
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
                nudgeState={NudgeAvailabilityPolicy.getState(todo.nudgeAvailability, now)}
                timeFormat={preference.timeFormat}
                isLinked={paneSizeClass === 'compact'}
                onNudge={onNudge}
                onOpenDetail={openTodoDetail}
              >
                {children}
              </FriendTodoList.Item>
            ))}
          </Box>
        </VStack>
      ))}
    </Box>
  );
}

interface FriendTodoListItemProps extends Pick<FriendTodoListProps, 'onNudge' | 'children'> {
  todo: FriendTodo;
  nudgeState: NudgeAvailabilityState;
  timeFormat: Preference['timeFormat'];
  /** 접힌 화면에서만 Link다. 펼친 화면은 같은 화면의 칸을 바꿔 미리볼 상세 화면이 없다 */
  isLinked: boolean;
  onOpenDetail: (todoId: number) => void;
}

function FriendTodoListItem({
  todo,
  nudgeState,
  timeFormat,
  isLinked,
  onNudge,
  onOpenDetail,
  children,
}: FriendTodoListItemProps) {
  const { t } = useTranslation('todo');
  const selectTodo = useSingleTap(onOpenDetail);
  // 접거나 펴기 전에는 서브투두 유무를 따른다. 처음 값으로만 두면 나중에 생긴 서브투두가 접힌 채 남는다
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);
  const isExpanded = userExpanded ?? SubTodoPolicy.hasSubTodos(todo.subTodos);
  const subTodoStats = SubTodoPolicy.getSubTodoStats(todo.subTodos);
  const dateFormatContext = useDateFormatContext();
  const formattedTime = formatTodoTime(todo, timeFormat, dateFormatContext);

  const openComments = () => selectTodo(todo.id);
  const hasSubTodos = SubTodoPolicy.hasSubTodos(todo.subTodos);

  return (
    <Box>
      <FriendTodoList.Link
        todo={todo}
        isLinked={isLinked}
        isTapOpening={!hasSubTodos}
        onNudge={nudgeState === 'AVAILABLE' ? () => onNudge(todo) : undefined}
        onOpen={openComments}
      >
        <TodoRow
          left={<TodoRow.Checkbox isSelected={todo.completed} color={todo.category.color} />}
          contents={
            <>
              <TodoRow.Label isCompleted={todo.completed}>{todo.title}</TodoRow.Label>
              {formattedTime != null && (
                <Text size="e1" color="muted">
                  {formattedTime}
                </Text>
              )}
              {hasSubTodos && (
                <TodoRow.Progress value={subTodoStats.completed} total={subTodoStats.total} />
              )}
            </>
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
              {children(todo, nudgeState)}
            </HStack>
          }
          onPress={hasSubTodos ? () => setUserExpanded(!isExpanded) : undefined}
        />
      </FriendTodoList.Link>
      {isExpanded && (
        <VStack className="ml-9 border-l border-gray-2 pl-4" gap={0}>
          {todo.subTodos.map((subTodo) => (
            <TodoRow
              key={subTodo.id}
              size="sm"
              left={
                <TodoRow.Checkbox
                  size="sm"
                  isSelected={subTodo.completed}
                  color={todo.category.color}
                />
              }
              contents={
                <TodoRow.Label size="sm" isCompleted={subTodo.completed}>
                  {subTodo.title}
                </TodoRow.Label>
              }
            />
          ))}
        </VStack>
      )}
    </Box>
  );
}
FriendTodoList.Item = FriendTodoListItem;

interface FriendTodoListLinkProps {
  todo: FriendTodo;
  isLinked: boolean;
  /** 하위 항목이 없는 행은 탭으로 상세를 연다. 하위 항목이 있으면 탭은 펼치기다 */
  isTapOpening: boolean;
  /** 찌를 수 있는 할 일에만 있다 */
  onNudge?: () => void;
  onOpen: () => void;
  children: ReactNode;
}

/** 탭 이동은 메뉴·댓글 버튼과 같은 `onOpen`(연타 막기)이 맡고 Link는 미리보기를 눌러 가는 이동만 맡는다 */
function FriendTodoListLink({
  todo,
  isLinked,
  isTapOpening,
  onNudge,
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
        {onNudge != null && (
          <Link.MenuAction icon="hand.point.up.left" onPress={onNudge}>
            {t('friendTodo.nudge')}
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
      <Result
        testID="friend-feed-unavailable"
        placement="inline"
        pose="disconnected"
        title={t('todo:friendTodo.unavailableTitle')}
        description={t('todo:friendTodo.unavailableDescription')}
        button={
          <Button onPress={() => selectFriend(undefined)}>
            {t('todo:friendTodo.backToMyFeed')}
          </Button>
        }
      />
    );
  }

  return <QueryErrorFallback placement="inline" title={t('todo:list.loadError')} reset={reset} />;
}
FriendTodoList.Error = FriendTodoListError;

function FriendTodoListEmpty({ action }: { action: ReactNode }) {
  const { t } = useTranslation('todo');
  const [selectedDateKey] = useFeedDateKey();
  const isToday = selectedDateKey === useTodayKey();

  return (
    <Result
      placement="inline"
      title={t('friendTodo.emptyTitle')}
      button={isToday ? action : undefined}
    />
  );
}
FriendTodoList.Empty = FriendTodoListEmpty;
