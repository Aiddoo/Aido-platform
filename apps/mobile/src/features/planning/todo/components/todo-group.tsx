import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import type { TodoCategoryWithCount } from '@src/features/planning/category/domains/todo-categories.model';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { getCategoryIcon } from '@src/features/planning/category/utils/category-icon.view-model';
import type { DateKey } from '@src/shared/date/date-key';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useIsScreenReaderEnabled } from '@src/shared/hooks/use-is-screen-reader-enabled';
import { useMoveItemActions } from '@src/shared/hooks/use-move-item-actions';
import { useOnScreenBlur } from '@src/shared/hooks/use-on-screen-blur';
import {
  type MovedPosition,
  type MoveOffset,
  useReorderableList,
} from '@src/shared/hooks/use-reorderable-list';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { Box, HStack, IconButton, PlusIcon, Text, TextSkeleton } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { formatCappedCount } from '@src/shared/utils/number-format';
import { useMutation } from '@tanstack/react-query';
import { range, take } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { PressableFeedback, Skeleton } from 'heroui-native';
import { useDeferredValue, useEffect, useEffectEvent, useState } from 'react';
import {
  NestedReorderableList,
  useIsActive,
  useReorderableDrag,
} from 'react-native-reorderable-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CategoryCompletion } from '../domains/daily-completion.model';
import type { TodoCategoryGroup } from '../domains/todo-list.model';
import { type Todo, TodoPolicy } from '../domains/todo.model';
import { useVisibleTodos } from '../hooks/use-visible-todos';
import { useReorderTodoMutationOptions } from '../queries/todo.mutations';
import {
  getCompletedTodoIds,
  hasTodosToSettle,
  isTodoExpanded,
  splitFinishedTodos,
} from '../utils/todo-group.view-model';
import { LIFTED_ROW_ANIMATIONS, TODO_FIRST_LINE_HEIGHT_PT } from '../utils/todo-row.geometry';
import { FinishedTodos } from './finished-todos';
import { MyTodoRow, type MyTodoRowProps } from './my-todo-row';
import { TodoFoldRow } from './todo-fold-row';
import { TodoRow } from './todo-row';

/** 끝낸 줄이 제자리에 머무는 시간. 잘못 눌렀으면 이 사이에 다시 누른다 */
const SETTLE_DELAY_MS = 1_100;
const PLUS_ICON_SIZE = 16;
/** 카테고리 머리의 수. 넘으면 "999+"라 이름이 밀리지 않는다 */
const MAX_SHOWN_COUNT = 999;

interface TodoGroupProps extends Pick<
  MyTodoRowProps,
  'date' | 'timeFormat' | 'isPushOff' | 'onOpenDetail'
> {
  group: TodoCategoryGroup<TodoCategoryWithCount>;
  /** 하루를 끝까지 읽지 못했을 때 서버가 센 수. 다 읽었으면 없고 목록으로 센다 */
  serverCount: CategoryCompletion | null;
  /** 처음에 그릴 줄 수. 나머지는 첫 화면이 보인 뒤에 이어 그린다 */
  initialRowCount: number;
  onRowHeldChange: (isHeld: boolean) => void;
}

/** 카테고리 하나의 할 일. 남은 줄은 끌어 옮기고, 끝낸 줄은 잠깐 뒤 아래로 내려간다 */
export function TodoGroup({
  group,
  serverCount,
  date,
  timeFormat,
  isPushOff,
  onOpenDetail,
  initialRowCount,
  onRowHeldChange,
}: TodoGroupProps) {
  const { t } = useTranslation('todo');
  const { category, todos } = group;
  const reorderTodo = useMutation(useReorderTodoMutationOptions());
  // 탭 화면의 아래 안전 영역에는 떠 있는 탭 막대가 들어 있다
  const { bottom: tabBarInset } = useSafeAreaInsets();
  const [isRowHeld, setIsRowHeld] = useState(false);
  // 줄이 끝낸 일로 옮겨 가거나 라이브러리가 줄을 새로 만들어도 펼침이 남게 묶음이 갖는다
  const [expandedById, setExpandedById] = useState<Readonly<Record<number, boolean>>>({});
  const [finishedIds, setFinishedIds] = useState(() => getCompletedTodoIds(todos));
  const isFirstScreenShown = useDeferredValue(true, false);

  const { activeTodos, finishedTodos } = splitFinishedTodos(todos, finishedIds);
  const { visibleTodos, hiddenTodoCount, firstShownTodoId, showMore } =
    useVisibleTodos(activeTodos);
  const drawnTodos = isFirstScreenShown ? visibleTodos : take(visibleTodos, initialRowCount);

  const { moveItem, ...reorderableList } = useReorderableList({
    items: drawnTodos,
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
    onHeldChange: (isHeld) => {
      setIsRowHeld(isHeld);
      onRowHeldChange(isHeld);
    },
  });

  useSettleTodos({
    todos,
    // 옮기는 중에 줄을 빼면 같은 줄이 위아래에 함께 보이거나 어디에도 없게 된다
    canSettle: hasTodosToSettle(todos, finishedIds) && !reorderableList.isHolding,
    onSettle: () => setFinishedIds(getCompletedTodoIds(todos)),
  });

  const setExpanded = (todoId: number, isExpanded: boolean) =>
    setExpandedById((current) => ({ ...current, [todoId]: isExpanded }));

  return (
    // 집은 줄이 아래 카테고리에 가리지 않는다. 값을 넣고 빼면 끄는 도중 네이티브 뷰가 옮겨 붙어 늘 둔다
    <Box style={{ zIndex: isRowHeld ? 1 : 0 }}>
      <TodoGroup.Header
        category={category}
        date={date}
        totalCount={serverCount?.totalTodos ?? todos.length}
        completedCount={serverCount?.completedTodos ?? getCompletedTodoIds(todos).size}
      />
      <Box className="pl-3">
        <NestedReorderableList
          {...reorderableList}
          // 켜지 않으면 React Native가 렌더마다 행 함수를 새로 만들어 모든 행이 다시 그려진다
          strictMode
          shouldUpdateActiveItem
          scrollEnabled={false}
          // 탭 막대에 가린 자리까지 끌지 않아도 스크롤이 시작된다
          autoscrollThresholdOffset={{ end: tabBarInset }}
          cellAnimations={LIFTED_ROW_ANIMATIONS}
          initialNumToRender={drawnTodos.length}
          keyExtractor={(todo) => String(todo.id)}
          renderItem={({ item, index }) => (
            <DraggableTodoRow
              todo={item}
              date={date}
              timeFormat={timeFormat}
              isPushOff={isPushOff}
              onOpenDetail={onOpenDetail}
              isExpanded={isTodoExpanded(item, expandedById)}
              onExpandedChange={setExpanded}
              shouldTakeFocus={item.id === firstShownTodoId}
              isFirst={index === 0}
              isLast={index === drawnTodos.length - 1}
              onMove={moveItem}
            />
          )}
        />
        {0 < hiddenTodoCount && (
          <TodoFoldRow label={t('list.showMore', { count: hiddenTodoCount })} onPress={showMore} />
        )}
        <FinishedTodos
          todos={finishedTodos}
          date={date}
          timeFormat={timeFormat}
          isPushOff={isPushOff}
          onOpenDetail={onOpenDetail}
          expandedById={expandedById}
          onExpandedChange={setExpanded}
        />
      </Box>
    </Box>
  );
}

interface SettleTodosOptions {
  todos: readonly Todo[];
  canSettle: boolean;
  onSettle: () => void;
}

/** 마지막 체크에서 잠깐 뒤에 부른다. 더 체크하면 처음부터 세고, 다시 눌러 풀면 부르지 않는다 */
function useSettleTodos({ todos, canSettle, onSettle }: SettleTodosOptions) {
  // 줄이 사라지면 스크린리더가 읽던 자리를 잃어, 켜져 있으면 화면을 떠날 때 내린다
  const isScreenReaderEnabled = useIsScreenReaderEnabled();
  const completedKey = [...getCompletedTodoIds(todos)].join();
  const settle = useEffectEvent(onSettle);

  useOnScreenBlur(() => {
    if (canSettle && isScreenReaderEnabled) {
      onSettle();
    }
  });

  useEffect(() => {
    if (!canSettle || isScreenReaderEnabled) {
      return undefined;
    }
    const timer = setTimeout(() => settle(), SETTLE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [canSettle, completedKey, isScreenReaderEnabled]);
}

interface TodoGroupHeaderProps {
  category: TodoCategoryWithCount;
  date: DateKey;
  totalCount: number;
  completedCount: number;
}

/** 그림을 누르면 카테고리를 고치고, 이름을 누르면 할 일을 더한다 */
function TodoGroupHeader({ category, date, totalCount, completedCount }: TodoGroupHeaderProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const router = useRouter();
  const push = useSingleTap(router.push);
  const isOptimistic = TodoCategoryPolicy.isOptimisticCategory(category);
  const countLabel =
    completedCount === totalCount
      ? t('list.allDone')
      : t('list.categoryCount', {
          completed: formatCappedCount(completedCount, MAX_SHOWN_COUNT),
          total: formatCappedCount(totalCount, MAX_SHOWN_COUNT),
        });

  return (
    <HStack align="center" className="pl-1" style={{ minHeight: TODO_FIRST_LINE_HEIGHT_PT.md }}>
      <IconButton
        accessibilityLabel={t('list.editCategory', { name: category.name })}
        icon={<CategoryIcon icon={getCategoryIcon(category)} color={category.color} />}
        isDisabled={isOptimistic}
        onPress={() =>
          push({
            pathname: '/todo-categories/[categoryId]/edit',
            params: { categoryId: category.id },
          })
        }
        testID={`todo-category-edit-${category.id}`}
      />
      <PressableFeedback
        className="min-h-11 flex-1 flex-row items-center gap-2 pr-4 pl-1"
        accessibilityRole="button"
        accessibilityLabel={t('list.addToCategory', { name: category.name })}
        accessibilityValue={totalCount === 0 ? undefined : { text: countLabel }}
        isDisabled={isOptimistic}
        onPress={() => push({ pathname: '/todo/new', params: { date, categoryId: category.id } })}
        testID={`todo-add-${category.id}`}
      >
        <Text size="b1" weight="bold" numberOfLines={1} className="shrink">
          {category.name}
        </Text>
        <Box className="size-6 items-center justify-center rounded-full bg-default">
          <PlusIcon
            width={fontScaledSize(PLUS_ICON_SIZE)}
            height={fontScaledSize(PLUS_ICON_SIZE)}
            colorClassName="text-accent"
          />
        </Box>
        {0 < totalCount && (
          <Text size="b4" weight="semibold" color="muted" className="ml-auto tabular-nums">
            {countLabel}
          </Text>
        )}
      </PressableFeedback>
    </HStack>
  );
}
TodoGroup.Header = TodoGroupHeader;

interface TodoGroupLoadingProps {
  rowCount: number;
  /** 카테고리를 먼저 받았으면 그림과 이름은 바로 보인다 */
  category?: Pick<TodoCategoryWithCount, 'name' | 'icon' | 'color'>;
}

function TodoGroupLoading({ rowCount, category }: TodoGroupLoadingProps) {
  return (
    <Box>
      <HStack
        align="center"
        className="pl-2"
        gap={8}
        style={{ minHeight: TODO_FIRST_LINE_HEIGHT_PT.md }}
      >
        {category == null ? (
          <>
            <Skeleton className="size-9 rounded-full" />
            <TextSkeleton size="b1" className="w-12" />
          </>
        ) : (
          <>
            <CategoryIcon icon={getCategoryIcon(category)} color={category.color} />
            <Text size="b1" weight="bold" numberOfLines={1} className="shrink">
              {category.name}
            </Text>
          </>
        )}
      </HStack>
      <Box className="pl-3">
        {range(rowCount).map((index) => (
          <TodoRow.Loading key={index} />
        ))}
      </Box>
    </Box>
  );
}
TodoGroup.Loading = TodoGroupLoading;

interface DraggableTodoRowProps extends Omit<MyTodoRowProps, 'onLongPress' | 'moveActions'> {
  isFirst: boolean;
  isLast: boolean;
  onMove: (todoId: number, offset: MoveOffset) => MovedPosition | null;
}

/** 끌기 훅은 끄는 목록 안에서만 부를 수 있어 줄 대신 부른다. 끝낸 줄은 목록 밖이라 이 부품을 쓰지 않는다 */
function DraggableTodoRow({
  todo,
  date,
  timeFormat,
  isPushOff,
  onOpenDetail,
  isExpanded,
  onExpandedChange,
  shouldTakeFocus,
  isFirst,
  isLast,
  onMove,
}: DraggableTodoRowProps) {
  const drag = useReorderableDrag();
  const isHeld = useIsActive();
  const moveActions = useMoveItemActions({ id: todo.id, isFirst, isLast, onMove });

  return (
    // 집은 줄은 열린 하위 할 일까지 흰 종이로 덮어 지나가는 줄과 겹쳐 보이지 않는다
    <Box className={cn(isHeld && 'rounded-field bg-background')}>
      {/* 받은 값을 하나씩 적어야 바뀐 것이 없는 줄이 다시 그려지지 않는다 */}
      <MyTodoRow
        todo={todo}
        date={date}
        timeFormat={timeFormat}
        isPushOff={isPushOff}
        onOpenDetail={onOpenDetail}
        isExpanded={isExpanded}
        onExpandedChange={onExpandedChange}
        shouldTakeFocus={shouldTakeFocus}
        onLongPress={drag}
        moveActions={moveActions}
      />
    </Box>
  );
}
