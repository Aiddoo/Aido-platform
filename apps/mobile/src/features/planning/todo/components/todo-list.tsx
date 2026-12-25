import { ReorderCoachmark } from '@src/features/device/coachmark/components/reorder-coachmark';
import type { Preference } from '@src/features/identity/preference/domains/preference.model';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { CategoryHeaderPill } from '@src/features/planning/category/components/category-header-pill';
import type { TodoCategoryWithCount } from '@src/features/planning/category/domains/todo-categories.model';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import type { DateKey } from '@src/shared/date/date-key';
import { canReorderItems } from '@src/shared/domains/reorderable-list.model';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMoveItemActions } from '@src/shared/hooks/use-move-item-actions';
import {
  type MovedPosition,
  type MoveOffset,
  useReorderableList,
} from '@src/shared/hooks/use-reorderable-list';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  ChatBubbleIcon,
  HStack,
  ICON_COUNT_BUTTON_ICON_SIZE,
  IconButton,
  IconCountButton,
  MoreIcon,
  PlusIcon,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  MIN_TOUCH_TARGET_PT,
  Text,
  TextButton,
  VStack,
} from '@src/shared/ui';
import { getAccessibilityActionProps } from '@src/shared/utils/accessibility-actions';
import { useMutation, useSuspenseQueries } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { PressableFeedback } from 'heroui-native';
import { type ComponentProps, useState } from 'react';
import {
  NestedReorderableList,
  useIsActive,
  useReorderableDrag,
} from 'react-native-reorderable-list';

import { type SubTodo, SubTodoPolicy } from '../domains/sub-todo.model';
import { TodoListPolicy } from '../domains/todo-list.model';
import { type Todo, TodoPolicy } from '../domains/todo.model';
import { useFeedDateKey } from '../hooks/use-feed-params';
import { useHighlightedTodoIndex } from '../hooks/use-highlighted-todo-index';
import { useIsTodoHighlighted } from '../hooks/use-is-todo-highlighted';
import { useOpenFeedTodoDetail } from '../hooks/use-open-feed-todo-detail';
import { useRevealTodoRow } from '../hooks/use-todo-reveal';
import { useToggleTodoWithReviewMutationOptions } from '../hooks/use-toggle-todo-with-review-mutation-options';
import {
  useReorderSubTodosMutationOptions,
  useToggleSubTodoMutationOptions,
} from '../queries/sub-todo.mutations';
import { useReorderTodoMutationOptions } from '../queries/todo.mutations';
import { useGetTodosByDateQueryOptions } from '../queries/todo.queries';
import { getVisibleTodos, VISIBLE_ROWS_STEP } from '../utils/todo-group.view-model';
import { formatTodoTime } from '../utils/todo-time.view-model';
import { TODO_ROW_ACCESSIBILITY_ACTION, TodoRow } from './todo-row';

/** 카테고리 알약 높이(Chip md의 위아래 8 + 가장 작은 글꼴 단계에서 b4가 바뀌는 e1의 줄 17) */
const CATEGORY_PILL_HEIGHT = 8 + 17;
/** 알약과 첫 할 일 줄 사이(`gap={8}`). 아래는 첫 줄과 겹치지 않게 이만큼만 넓히고 모자란 만큼 위로 채운다 */
const CATEGORY_PILL_ROW_GAP = 8;
const CATEGORY_PILL_HIT_SLOP = {
  top: MIN_TOUCH_TARGET_PT - CATEGORY_PILL_HEIGHT - CATEGORY_PILL_ROW_GAP,
  bottom: CATEGORY_PILL_ROW_GAP,
  left: 8,
  right: 8,
};

interface TodoListProps {
  /** 알림 권한은 위층 기능이라 이 목록이 조회하지 못해 화면이 넘긴다. 켜져 있으면 시간 옆 종 꺼짐을 그리지 않는다 */
  isReminderOff?: boolean;
}

export function TodoList({ isReminderOff = false }: TodoListProps) {
  const [date] = useFeedDateKey();
  // 행마다 route 훅을 부르면 URL이 바뀔 때마다 행 수만큼 params를 다시 파싱한다. 목록이 한 번 읽어 넘긴다
  const openTodoDetail = useOpenFeedTodoDetail();

  const { categoryGroups, timeFormat } = useSuspenseQueries({
    queries: [
      useGetTodoCategoriesQueryOptions(),
      useGetTodosByDateQueryOptions({ date }),
      useGetPreferenceQueryOptions(),
    ],
    combine: ([categories, todosByDate, preference]) => ({
      categoryGroups: TodoListPolicy.groupByCategories(
        todosByDate.data,
        categories.data.categories,
      ),
      timeFormat: preference.data.timeFormat,
    }),
  });

  const canReorderTodos = categoryGroups.some((group) => canReorderItems(group.todos.length));

  return (
    <Box gap={16}>
      {categoryGroups.map((group) => (
        <Box key={group.category.id} gap={8}>
          <CategoryAddPill category={group.category} date={date} />

          <TodoReorderableList
            items={group.todos}
            date={date}
            timeFormat={timeFormat}
            isReminderOff={isReminderOff}
            onOpenDetail={openTodoDetail}
          />
        </Box>
      ))}
      {/* 목록 위에 나타나면 행이 통째로 밀려 누르려던 곳이 움직인다. 나타나고 닫혀도 행은 그 자리다 */}
      {canReorderTodos && <ReorderCoachmark kind="todo" />}
    </Box>
  );
}

interface TodoListItemProps {
  todo: Todo;
  date: DateKey;
  timeFormat: Preference['timeFormat'];
  isReminderOff: boolean;
  onOpenDetail: (todoId: number) => void;
  isFirst: boolean;
  isLast: boolean;
  onMove: (todoId: number, offset: MoveOffset) => MovedPosition | null;
}

function TodoListItem({
  todo,
  date,
  timeFormat,
  isReminderOff,
  onOpenDetail,
  isFirst,
  isLast,
  onMove,
}: TodoListItemProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const dateFormatContext = useDateFormatContext();

  // 접거나 펴기 전에는 서브투두 유무를 따른다. 처음 값으로만 두면 나중에 생긴 서브투두가 접힌 채 남는다
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);

  const drag = useReorderableDrag();
  const isActive = useIsActive();
  const selectTodo = useSingleTap(onOpenDetail);
  const router = useRouter();
  const push = useSingleTap(router.push);
  const isHighlighted = useIsTodoHighlighted(todo.id);
  const rowRef = useRevealTodoRow(isHighlighted);
  const toggleTodo = useMutation(useToggleTodoWithReviewMutationOptions());

  const isExpanded = userExpanded ?? SubTodoPolicy.hasSubTodos(todo.subTodos);
  const subTodoStats = SubTodoPolicy.getSubTodoStats(todo.subTodos);
  const formattedTime = formatTodoTime(todo, timeFormat, dateFormatContext);
  const isOptimistic = TodoPolicy.isOptimisticTodo(todo);

  const handleRowPress = () => setUserExpanded(!isExpanded);

  const handleCommentsPress = () => selectTodo(todo.id);

  const handleActionsPress = () =>
    push({ pathname: '/todo/[todoId]/actions', params: { todoId: todo.id, date } });

  const handleCompletedToggle = () =>
    toggleTodo.mutate({
      todoId: todo.id,
      body: { completed: !todo.completed },
      date,
    });

  const moveActions = useMoveItemActions({ id: todo.id, isFirst, isLast, onMove });
  /** 행이 하나의 접근성 요소로 읽히므로 안쪽 체크박스·댓글·더보기를 VoiceOver/TalkBack 동작으로 제공한다. */
  const accessibilityActions = [
    {
      name: TODO_ROW_ACCESSIBILITY_ACTION.toggleCompleted,
      label: t(todo.completed ? 'actions.uncomplete' : 'actions.complete'),
      onAction: handleCompletedToggle,
    },
    {
      name: TODO_ROW_ACCESSIBILITY_ACTION.comments,
      label: t('detail.open'),
      onAction: handleCommentsPress,
    },
    {
      name: TODO_ROW_ACCESSIBILITY_ACTION.more,
      label: t('actions.more'),
      onAction: handleActionsPress,
    },
    ...moveActions,
  ];

  return (
    <TodoRow
      ref={rowRef}
      testID={`todo-row-${todo.id}`}
      {...getAccessibilityActionProps(isOptimistic ? [] : accessibilityActions)}
      isHighlighted={isHighlighted}
      left={
        <TodoRow.Checkbox
          testID={`todo-checkbox-${todo.id}`}
          priority={todo.priority}
          accessibilityLabel={todo.title}
          isSelected={todo.completed}
          onSelectedChange={isOptimistic ? undefined : handleCompletedToggle}
          isDisabled={toggleTodo.isPending}
        />
      }
      top={
        <TodoRow.TitleLine
          label={
            <HStack className="flex-1" align="start" gap={6}>
              <TodoRow.Priority priority={todo.priority} isCompleted={todo.completed} />
              <TodoRow.Label isCompleted={todo.completed} className="flex-1">
                {todo.title}
              </TodoRow.Label>
            </HStack>
          }
          isPrivate={TodoPolicy.isPrivateTodo(todo)}
        />
      }
      middle={
        formattedTime != null || TodoPolicy.isRecurringTodo(todo) ? (
          <TodoRow.ScheduleLine
            repeat={todo.repeat}
            isRepeating={TodoPolicy.isRecurringTodo(todo)}
            timeLabel={formattedTime}
            isReminderOff={
              (isReminderOff || TodoPolicy.isReminderTurnedOff(todo)) && !todo.completed
            }
          />
        ) : undefined
      }
      bottom={
        SubTodoPolicy.hasSubTodos(todo.subTodos) ? (
          <TodoRow.Progress value={subTodoStats.completed} total={subTodoStats.total} />
        ) : undefined
      }
      right={
        <HStack gap={8} align="center">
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
            onPress={isOptimistic ? undefined : handleCommentsPress}
            accessibilityRole="button"
            accessibilityLabel={t('detail.open')}
          />
          <IconButton
            accessibilityLabel={t('actions.more')}
            icon={
              <MoreIcon
                width={fontScaledSize(20)}
                height={fontScaledSize(20)}
                colorClassName="text-gray-5"
              />
            }
            className="size-5 min-h-0 min-w-0"
            hitSlop={8}
            onPress={isOptimistic ? undefined : handleActionsPress}
            testID={`todo-more-${todo.id}`}
          />
        </HStack>
      }
      onPress={handleRowPress}
      onLongPress={drag}
      isActive={isActive}
      isDisabled={isOptimistic}
    >
      {isExpanded && (
        <Box className="ml-9">
          <SubTodos todo={todo} date={date} />
        </Box>
      )}
    </TodoRow>
  );
}
TodoList.Item = TodoListItem;

function TodoListLoading() {
  return (
    <Box gap={8}>
      <CategoryHeaderPill.Loading className="self-start" />
      <Box>
        {range(5).map((index) => (
          <TodoRow.Loading key={index} />
        ))}
      </Box>
    </Box>
  );
}
TodoList.Loading = TodoListLoading;

function TodoListError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['todo', 'common']);

  return <QueryErrorFallback placement="inline" title={t('list.loadError')} reset={reset} />;
}
TodoList.Error = TodoListError;

interface CategoryAddPillProps {
  category: TodoCategoryWithCount;
  date: DateKey;
}

function CategoryAddPill({ category, date }: CategoryAddPillProps) {
  const fontScaledSize = useFontScaledSize();
  const router = useRouter();
  const push = useSingleTap(router.push);

  return (
    <PressableFeedback
      onPress={() => push({ pathname: '/todo/new', params: { date, categoryId: category.id } })}
      isDisabled={TodoCategoryPolicy.isOptimisticCategory(category)}
      hitSlop={CATEGORY_PILL_HIT_SLOP}
      testID={`todo-add-${category.id}`}
      className="self-start"
    >
      <CategoryHeaderPill label={category.name} color={category.color} pointerEvents="none">
        <PlusIcon
          width={fontScaledSize(14)}
          height={fontScaledSize(14)}
          colorClassName="text-gray-8"
        />
      </CategoryHeaderPill>
    </PressableFeedback>
  );
}

interface TodoReorderableListProps {
  items: Todo[];
  /** 보고 있는 날짜. 여러 날 할 일은 시작일이 아니라 이 날짜 목록을 고친다 */
  date: DateKey;
  timeFormat: Preference['timeFormat'];
  isReminderOff: boolean;
  onOpenDetail: (todoId: number) => void;
}

function TodoReorderableList({
  items,
  date,
  timeFormat,
  isReminderOff,
  onOpenDetail,
}: TodoReorderableListProps) {
  const { t } = useTranslation('todo');
  const reorderTodo = useMutation(useReorderTodoMutationOptions());
  const { visibleTodos, showMore } = useVisibleTodos(items);
  const hiddenTodoCount = items.length - visibleTodos.length;
  const { moveItem, ...reorderableList } = useReorderableList({
    items: visibleTodos,
    isPending: reorderTodo.isPending,
    error: reorderTodo.error,
    getItemId: (todo) => todo.id,
    isOptimistic: (todo) => TodoPolicy.isOptimisticTodo(todo),
    onReorder: ({ instruction: { movedId, targetId, position }, items: reorderedTodos }) => {
      reorderTodo.mutate({
        todoId: movedId,
        input: { targetTodoId: targetId, position },
        date,
        todoIds: reorderedTodos.map((todo) => todo.id),
      });
    },
  });

  return (
    <>
      <NestedReorderableList
        {...reorderableList}
        // 켜지 않으면 React Native가 렌더마다 행 함수를 새로 만들어 모든 행이 다시 그려진다
        strictMode
        shouldUpdateActiveItem
        scrollEnabled={false}
        initialNumToRender={visibleTodos.length}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item, index }) => (
          <TodoList.Item
            todo={item}
            date={date}
            timeFormat={timeFormat}
            isReminderOff={isReminderOff}
            onOpenDetail={onOpenDetail}
            isFirst={index === 0}
            isLast={index === visibleTodos.length - 1}
            onMove={moveItem}
          />
        )}
      />
      {0 < hiddenTodoCount && (
        <TextButton size="sm" className="self-start" onPress={showMore}>
          {t('list.showMore', { count: hiddenTodoCount })}
        </TextButton>
      )}
    </>
  );
}

/** 접힌 곳의 할 일을 밝히면 거기까지 편다. 빛이 꺼져도 다시 접지 않는다 */
function useVisibleTodos(todos: Todo[]) {
  const [rowLimit, setRowLimit] = useState(VISIBLE_ROWS_STEP);
  const [revealedRowCount, setRevealedRowCount] = useState(0);
  const highlightedRowCount = useHighlightedTodoIndex(todos) + 1;

  if (revealedRowCount < highlightedRowCount) {
    setRevealedRowCount(highlightedRowCount);
  }

  return {
    visibleTodos: getVisibleTodos(todos, { rowLimit, revealedRowCount }),
    showMore: () => setRowLimit((current) => current + VISIBLE_ROWS_STEP),
  };
}

interface SubTodosProps {
  todo: Todo;
  date: DateKey;
}

/** 펼친 할 일만 그려 접힌 줄은 하위 할 일의 저장과 끌기를 준비하지 않는다 */
function SubTodos({ todo, date }: SubTodosProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const router = useRouter();
  const push = useSingleTap(router.push);
  const toggleSubTodo = useMutation(useToggleSubTodoMutationOptions());
  const reorderSubTodos = useMutation(useReorderSubTodosMutationOptions());
  const { moveItem, ...reorderableList } = useReorderableList({
    items: todo.subTodos,
    isPending: reorderSubTodos.isPending,
    error: reorderSubTodos.error,
    getItemId: (subTodo) => subTodo.id,
    isOptimistic: (subTodo) => SubTodoPolicy.isOptimisticSubTodo(subTodo),
    onReorder: ({ items: reorderedSubTodos }) => {
      reorderSubTodos.mutate({
        todoId: todo.id,
        subTodoIds: reorderedSubTodos.map((subTodo) => subTodo.id),
        date,
      });
    },
  });

  const handleAddSubTodoPress = () =>
    push({ pathname: '/todo/[todoId]/sub-todos/new', params: { todoId: todo.id, date } });

  const handleSubTodoMorePress = (subTodo: SubTodo) =>
    push({
      pathname: '/todo/[todoId]/sub-todos/[subTodoId]/actions',
      params: { todoId: todo.id, subTodoId: subTodo.id, date },
    });

  return (
    <VStack className="border-l border-gray-2 pl-4" gap={0}>
      <NestedReorderableList
        {...reorderableList}
        // 켜지 않으면 React Native가 렌더마다 행 함수를 새로 만들어 모든 행이 다시 그려진다
        strictMode
        shouldUpdateActiveItem
        scrollEnabled={false}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item, index }) => (
          <SubTodoItem
            subTodoId={item.id}
            isFirst={index === 0}
            isLast={index === todo.subTodos.length - 1}
            onMove={moveItem}
            testID={`sub-todo-checkbox-${item.id}`}
            label={item.title}
            isSelected={item.completed}
            isDisabled={SubTodoPolicy.isOptimisticSubTodo(item)}
            onSelectedChange={(isCompleted) =>
              toggleSubTodo.mutate({
                todoId: todo.id,
                subTodoId: item.id,
                isCompleted,
                date,
              })
            }
            onMorePress={() => handleSubTodoMorePress(item)}
          />
        )}
      />

      {SubTodoPolicy.canAddSubTodo(todo.subTodos) && (
        <PressableFeedback onPress={handleAddSubTodoPress} hitSlop={8} className="py-1.5">
          <HStack gap={8} align="center">
            <PlusIcon
              width={fontScaledSize(14)}
              height={fontScaledSize(14)}
              colorClassName="text-gray-4"
            />
            <Text size="e1" color="muted">
              {t('subTodo.addItem')}
            </Text>
          </HStack>
        </PressableFeedback>
      )}
    </VStack>
  );
}

interface SubTodoItemProps extends Omit<ComponentProps<typeof TodoRow.Checkbox>, 'children'> {
  subTodoId: number;
  isFirst: boolean;
  isLast: boolean;
  onMove: (subTodoId: number, offset: MoveOffset) => MovedPosition | null;
  label: string;
  isSelected: boolean;
  onSelectedChange: (checked: boolean) => void;
  onMorePress: () => void;
}

/** 끌어서 순서를 바꾸는 목록의 칸이라 끌기 훅을 스스로 읽는다 */
function SubTodoItem({
  subTodoId,
  isFirst,
  isLast,
  onMove,
  label,
  isSelected,
  onSelectedChange,
  onMorePress,
  isDisabled,
  ...checkboxProps
}: SubTodoItemProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const drag = useReorderableDrag();
  const isActive = useIsActive();

  const moveActions = useMoveItemActions({ id: subTodoId, isFirst, isLast, onMove });
  const accessibilityActions = [
    {
      name: TODO_ROW_ACCESSIBILITY_ACTION.toggleCompleted,
      label: t(isSelected ? 'actions.uncomplete' : 'actions.complete'),
      onAction: () => onSelectedChange(!isSelected),
    },
    { name: TODO_ROW_ACCESSIBILITY_ACTION.more, label: t('actions.more'), onAction: onMorePress },
    ...moveActions,
  ];

  return (
    <TodoRow
      {...getAccessibilityActionProps(isDisabled ? [] : accessibilityActions)}
      left={
        <TodoRow.Checkbox
          {...checkboxProps}
          isSelected={isSelected}
          onSelectedChange={onSelectedChange}
          isDisabled={isDisabled}
        />
      }
      top={<TodoRow.Label isCompleted={isSelected}>{label}</TodoRow.Label>}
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
          className="size-5 min-h-0 min-w-0"
          hitSlop={8}
          onPress={isDisabled ? undefined : onMorePress}
        />
      }
      onLongPress={drag}
      isActive={isActive}
      isDisabled={isDisabled}
    />
  );
}
