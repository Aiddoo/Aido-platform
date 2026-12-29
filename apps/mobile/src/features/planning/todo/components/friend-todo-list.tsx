import type { Preference } from '@src/features/identity/preference/domains/preference.model';
import { useGetTimeFormatQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import {
  type NudgeAvailability,
  NudgeAvailabilityPolicy,
  type NudgeAvailabilityState,
} from '@src/shared/domains/nudge-availability.model';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  ChatBubbleIcon,
  HeightReveal,
  HStack,
  ICON_COUNT_BUTTON_ICON_SIZE,
  IconCountButton,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  RefetchErrorNotice,
  Result,
  Text,
  ThreadLineBranch,
  TodoIllustration,
  usePaneSizeClass,
  VStack,
  PawIcon,
  SettingsListGroup,
  useOpenSheet,
} from '@src/shared/ui';
import { getAccessibilityActionProps } from '@src/shared/utils/accessibility-actions';
import { useQuery, useSuspenseQueries } from '@tanstack/react-query';
import { compact } from 'es-toolkit';
import { Link } from 'expo-router';
import { type ReactNode, useState } from 'react';

import { SUB_TODO_THREAD, TODO_FIRST_LINE_HEIGHT_PT } from '../constants/todo-row.constants';
import type { FriendTodo, FriendTodoCategoryGroup } from '../domains/friend-todo.model';
import { type SubTodo, SubTodoPolicy } from '../domains/sub-todo.model';
import { isFriendFeedUnavailableError } from '../domains/todo.error';
import { useFeedDateKey, useFeedFriendId } from '../hooks/use-feed-params';
import { useOpenFeedTodoDetail } from '../hooks/use-open-feed-todo-detail';
import { selectFriendTodoGroups, useGetFriendTodosQueryOptions } from '../queries/todo.queries';
import { getTodoRowLabel } from '../utils/todo-row.view-model';
import { formatTodoTime } from '../utils/todo-time.view-model';
import { SubTodoTrunk } from './sub-todo-trunk';
import { TodoGroup } from './todo-group';
import { TODO_ROW_ACCESSIBILITY_ACTION, TodoRow } from './todo-row';

const GROUP_GAP = 12;
const { x, toX, y } = SUB_TODO_THREAD;

interface FriendTodoListProps {
  /** 피드가 친구임을 확인한 사람. route의 friendId는 더는 친구가 아닌 사람일 수 있다 */
  friend: { id: string; remindNudgeAvailability: NudgeAvailability };
  /** 길게 누른 메뉴에서 콕을 고르면 부른다. 찌를 수 있는 할 일에만 그 메뉴가 있다 */
  onNudge: (todo: FriendTodo) => void;
  /** 친구에게 할 일이 없는 오늘 빈 화면에 붙는 행동(독촉 콕 등) */
  emptyAction: ReactNode;
  /** 댓글 버튼 앞의 콕. 콕은 위층 기능이라 화면이 그린다 */
  children: (todo: FriendTodo, nudgeState: NudgeAvailabilityState) => ReactNode;
}

/** 친구의 그날 할 일 */
export function FriendTodoList({ friend, onNudge, emptyAction, children }: FriendTodoListProps) {
  // 행마다 route 훅을 부르면 URL이 바뀔 때마다 행 수만큼 params를 다시 파싱한다. 목록이 한 번 읽어 넘긴다
  const [dateKey] = useFeedDateKey();
  const openTodoDetail = useNavigationTap(useOpenFeedTodoDetail());
  const paneSizeClass = usePaneSizeClass();
  const now = useMinuteNow();
  const [{ data: categoryGroups }, { data: timeFormat }] = useSuspenseQueries({
    queries: [
      {
        ...useGetFriendTodosQueryOptions({ friendUserId: friend.id, date: dateKey }),
        select: selectFriendTodoGroups,
      },
      useGetTimeFormatQueryOptions(),
    ],
  });
  // 링크 미리보기와 메뉴는 iOS에만 있고, 펼친 화면은 같은 화면의 칸을 바꿔 미리볼 상세 화면이 없다
  const hasLinkMenu = process.env.EXPO_OS === 'ios' && paneSizeClass === 'compact';

  if (categoryGroups.length === 0) {
    return (
      <FriendTodoList.Empty
        canRemind={NudgeAvailabilityPolicy.canNudge(friend.remindNudgeAvailability, now)}
        action={emptyAction}
      />
    );
  }

  return (
    <VStack gap={GROUP_GAP}>
      {categoryGroups.map((group) => (
        <Box key={group.category.id}>
          <GroupHeader group={group} />
          <Box className="pl-4">
            {group.todos.map((todo) => (
              <FriendTodoList.Item
                key={todo.id}
                todo={todo}
                nudgeState={NudgeAvailabilityPolicy.getState(todo.nudgeAvailability, now)}
                timeFormat={timeFormat}
                hasLinkMenu={hasLinkMenu}
                onOpenDetail={openTodoDetail}
                onNudge={onNudge}
              >
                {children}
              </FriendTodoList.Item>
            ))}
          </Box>
        </Box>
      ))}
      <FriendTodoList.RefetchError friend={friend} />
    </VStack>
  );
}

/** 내 할 일의 카테고리 머리와 같은 자리다. 친구의 것이라 고치거나 더하지 않는다 */
function GroupHeader({ group: { category } }: { group: FriendTodoCategoryGroup }) {
  return (
    <HStack
      accessible
      accessibilityRole="header"
      align="center"
      className="pr-4 pl-1"
      style={{ minHeight: TODO_FIRST_LINE_HEIGHT_PT.md }}
    >
      <Box className="size-11 items-center justify-center">
        <CategoryIcon icon={TodoCategoryPolicy.getIcon(category)} color={category.color} />
      </Box>
      <Text size="b1" weight="bold" numberOfLines={1} className="shrink">
        {category.name}
      </Text>
    </HStack>
  );
}

interface FriendTodoListItemProps extends Pick<FriendTodoListProps, 'onNudge' | 'children'> {
  todo: FriendTodo;
  nudgeState: NudgeAvailabilityState;
  timeFormat: Preference['timeFormat'];
  /** 길게 누르면 링크 미리보기와 메뉴가 뜬다. 없으면 같은 두 가지를 고르는 시트를 연다 */
  hasLinkMenu: boolean;
  onOpenDetail: (todoId: number) => void;
}

function FriendTodoListItem({
  todo,
  nudgeState,
  timeFormat,
  hasLinkMenu,
  onOpenDetail,
  onNudge,
  children,
}: FriendTodoListItemProps) {
  const { t, i18n } = useTranslation('todo');
  const dateFormatContext = useDateFormatContext();
  const openFriendTodoMenu = useOpenFriendTodoMenu();
  const hasSubTodos = SubTodoPolicy.hasSubTodos(todo.subTodos);
  // 접거나 펴기 전에는 서브투두 유무를 따른다. 처음 값으로만 두면 나중에 생긴 서브투두가 접힌 채 남는다
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);
  const isExpanded = hasSubTodos && (userExpanded ?? true);
  const timeLabel = formatTodoTime(todo, timeFormat, dateFormatContext);

  const openDetail = () => onOpenDetail(todo.id);
  const nudge = nudgeState === 'AVAILABLE' ? () => onNudge(todo) : undefined;
  const openMenu = async () => {
    const choice = await openFriendTodoMenu({ title: todo.title, canNudge: nudge != null });
    if (choice === 'detail') {
      openDetail();
    }
    if (choice === 'nudge') {
      onNudge(todo);
    }
  };

  const row = (
    <TodoRow
      className="pr-1"
      accessibilityLabel={getTodoRowLabel(todo, {
        timeLabel,
        isReminderSilent: false,
        language: i18n.language,
      })}
      accessibilityState={{
        checked: todo.completed,
        expanded: hasSubTodos ? isExpanded : undefined,
      }}
      {...getAccessibilityActionProps(
        compact([
          {
            name: TODO_ROW_ACCESSIBILITY_ACTION.comments,
            label: t('detail.open'),
            onAction: openDetail,
          },
          nudge != null && {
            name: TODO_ROW_ACCESSIBILITY_ACTION.nudge,
            label: t('friendTodo.nudge'),
            onAction: nudge,
          },
        ]),
      )}
      left={
        <TodoRow.Checkbox
          isSelected={todo.completed}
          color={todo.category.color}
          priority={todo.priority}
        />
      }
      contents={
        <>
          <TodoRow.Label isCompleted={todo.completed}>{todo.title}</TodoRow.Label>
          <TodoRow.MetaLine todo={todo} timeLabel={timeLabel} isExpanded={isExpanded} />
        </>
      }
      right={
        <HStack align="center">
          {children(todo, nudgeState)}
          <IconCountButton
            icon={
              <ChatBubbleIcon
                width={ICON_COUNT_BUTTON_ICON_SIZE}
                height={ICON_COUNT_BUTTON_ICON_SIZE}
                colorClassName="text-muted"
                faceColorClassName="text-accent-face-muted"
              />
            }
            count={todo.commentCount}
            onPress={openDetail}
            accessibilityRole="button"
            accessibilityLabel={t('detail.open')}
          />
        </HStack>
      }
      onPress={hasSubTodos ? () => setUserExpanded(!isExpanded) : openDetail}
      onLongPress={hasLinkMenu ? undefined : openMenu}
    />
  );

  return (
    <>
      <Box>
        <SubTodoTrunk isVisible={isExpanded} todo={todo} />
        {hasLinkMenu ? (
          <FriendTodoList.Link todo={todo} onOpenDetail={openDetail} onNudge={nudge}>
            {row}
          </FriendTodoList.Link>
        ) : (
          row
        )}
      </Box>
      <HeightReveal isOpen={isExpanded}>
        <FriendSubTodos subTodos={todo.subTodos} color={todo.category.color} />
      </HeightReveal>
    </>
  );
}
FriendTodoList.Item = FriendTodoListItem;

/** 부모의 실에 매달린 하위 할 일. 친구의 것이라 읽기만 한다 */
function FriendSubTodos({ subTodos, color }: { subTodos: readonly SubTodo[]; color: string }) {
  const lastDoneIndex = subTodos.findLastIndex((subTodo) => subTodo.completed);

  return subTodos.map((subTodo, index) => (
    <Box key={subTodo.id}>
      <ThreadLineBranch
        x={x}
        toX={toX}
        y={y}
        color={color}
        isDone={subTodo.completed}
        hasMore={index < subTodos.length - 1}
        hasDoneBelow={index < lastDoneIndex}
      />
      <TodoRow
        size="sm"
        className="pl-8"
        left={<TodoRow.Checkbox size="sm" isSelected={subTodo.completed} color={color} />}
        contents={
          <TodoRow.Label size="sm" isCompleted={subTodo.completed}>
            {subTodo.title}
          </TodoRow.Label>
        }
      />
    </Box>
  ));
}

interface FriendTodoMenuActions {
  onOpenDetail: () => void;
  /** 찌를 수 있는 할 일에만 있다 */
  onNudge: (() => void) | undefined;
}

interface FriendTodoListLinkProps extends FriendTodoMenuActions {
  todo: FriendTodo;
  children: ReactNode;
}

/** iOS에서 길게 누르면 뜨는 상세 미리보기와 메뉴. 누르는 것은 줄이 맡아 Link는 미리보기를 눌러 가는 이동만 한다 */
function FriendTodoListLink({ todo, onOpenDetail, onNudge, children }: FriendTodoListLinkProps) {
  const { t } = useTranslation('todo');

  return (
    <Link
      href={{ pathname: '/todo/[todoId]', params: { todoId: todo.id } }}
      asChild
      onPress={(event) => event.preventDefault()}
    >
      <Link.Trigger>{children}</Link.Trigger>
      <Link.Preview />
      <Link.Menu>
        <Link.MenuAction icon="text.bubble" onPress={onOpenDetail}>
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
    <VStack gap={GROUP_GAP}>
      <TodoGroup.Loading rowCount={2} />
      <TodoGroup.Loading rowCount={1} />
    </VStack>
  );
}
FriendTodoList.Loading = FriendTodoListLoading;

/** 요청은 목록이 하고 여기서는 결과만 읽는다 */
function FriendTodoListRefetchError({ friend }: Pick<FriendTodoListProps, 'friend'>) {
  const [date] = useFeedDateKey();
  const todos = useQuery({
    ...useGetFriendTodosQueryOptions({ friendUserId: friend.id, date }),
    enabled: false,
  });

  return <RefetchErrorNotice query={todos} className="px-4" />;
}
FriendTodoList.RefetchError = FriendTodoListRefetchError;

function FriendTodoListError({ error, reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['todo', 'common']);
  const [_friendId, selectFriend] = useFeedFriendId();

  if (isFriendFeedUnavailableError(error)) {
    return (
      <Result
        icon={<TodoIllustration size="block" />}
        testID="friend-feed-unavailable"
        placement="inline"
        title={t('todo:friendTodo.unavailableTitle')}
        description={t('todo:friendTodo.unavailableDescription')}
        button={
          <Result.Button onPress={() => selectFriend(undefined)}>
            {t('todo:friendTodo.backToMyFeed')}
          </Result.Button>
        }
      />
    );
  }

  return <QueryErrorFallback placement="inline" title={t('todo:list.loadError')} reset={reset} />;
}
FriendTodoList.Error = FriendTodoListError;

interface FriendTodoListEmptyProps {
  /** 지금 콕을 보낼 수 있다. 버튼이 없거나 이미 보냈으면 누르라고 권하지 않는다 */
  canRemind: boolean;
  action: ReactNode;
}

function FriendTodoListEmpty({ canRemind, action }: FriendTodoListEmptyProps) {
  const { t } = useTranslation('todo');
  const [selectedDateKey] = useFeedDateKey();
  const isToday = selectedDateKey === useTodayKey();

  return (
    <Result
      icon={<TodoIllustration />}
      placement="inline"
      title={t('friendTodo.emptyTitle')}
      description={isToday && canRemind ? t('friendTodo.emptyDescription') : undefined}
      button={isToday ? action : undefined}
    />
  );
}
FriendTodoList.Empty = FriendTodoListEmpty;

/** 발자국은 옅은 면이 없는 그림이라 `SettingsListGroup.Icon`에 넣지 못한다. 크기는 같다 */
const NUDGE_ICON_SIZE = 24;

interface FriendTodoMenuTarget {
  title: string;
  canNudge: boolean;
}

/** 친구의 할 일을 길게 눌렀을 때의 시트. 링크 미리보기와 메뉴가 있는 iPhone 밖에서 같은 두 가지를 고른다 */
function useOpenFriendTodoMenu() {
  const openSheet = useOpenSheet();

  return ({ title, canNudge }: FriendTodoMenuTarget) =>
    openSheet<'detail' | 'nudge'>((close) => (
      <FriendTodoMenu
        title={title}
        onOpenDetail={() => close('detail')}
        onNudge={canNudge ? () => close('nudge') : undefined}
      />
    ));
}

interface FriendTodoMenuProps extends FriendTodoMenuActions {
  title: string;
}

function FriendTodoMenu({ title, onOpenDetail, onNudge }: FriendTodoMenuProps) {
  const { t } = useTranslation('todo');

  const fontScaledSize = useFontScaledSize();
  const nudgeIconSize = fontScaledSize(NUDGE_ICON_SIZE);

  return (
    <VStack gap={12}>
      <Text size="b1" weight="bold" numberOfLines={2}>
        {title}
      </Text>
      <SettingsListGroup className="-mx-4 bg-transparent py-0">
        <SettingsListGroup.Item
          icon={<SettingsListGroup.Icon Icon={ChatBubbleIcon} />}
          label={t('detail.open')}
          onPress={onOpenDetail}
        />
        {onNudge != null && (
          <SettingsListGroup.Item
            icon={
              <PawIcon
                width={nudgeIconSize}
                height={nudgeIconSize}
                colorClassName="text-foreground"
              />
            }
            label={t('friendTodo.nudge')}
            hasArrow={false}
            onPress={onNudge}
          />
        )}
      </SettingsListGroup>
    </VStack>
  );
}
