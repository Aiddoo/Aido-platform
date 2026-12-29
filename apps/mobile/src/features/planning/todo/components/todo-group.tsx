import { useTodoHighlightStore } from '@src/bootstrap/providers/di-context';
import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import type { TodoCategoryWithCount } from '@src/features/planning/category/domains/todo-categories.model';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { ANIMATION } from '@src/shared/constants/animation';
import type { DateKey } from '@src/shared/date/date-key';
import { type EffectLevel, useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useIsScreenReaderEnabled } from '@src/shared/hooks/use-is-screen-reader-enabled';
import { useMoveItemActions } from '@src/shared/hooks/use-move-item-actions';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useOnScreenBlur } from '@src/shared/hooks/use-on-screen-blur';
import {
  type MovedPosition,
  type MoveOffset,
  useReorderableList,
} from '@src/shared/hooks/use-reorderable-list';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  Box,
  HeightReveal,
  HStack,
  IconButton,
  LiftedRow,
  PlusIcon,
  ScallopedShape,
  Text,
  TextSkeleton,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useMutation } from '@tanstack/react-query';
import { partition, range, take } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { PressableFeedback, Skeleton } from 'heroui-native';
import {
  type ReactNode,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
} from 'react';
import Animated, { FadeIn, LayoutAnimationConfig } from 'react-native-reanimated';
import { NestedReorderableList, useReorderableDrag } from 'react-native-reorderable-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  TODO_FIRST_LINE_HEIGHT_PT,
  TODO_STAMP_GAP_PT,
  TODO_STAMP_SIZE_PT,
} from '../constants/todo-row.constants';
import type { TodoCategoryGroup } from '../domains/todo-list.model';
import { type Todo, TodoPolicy } from '../domains/todo.model';
import { useReorderTodoMutationOptions } from '../queries/todo.mutations';
import {
  getCompletedTodoIds,
  getFoldedTodoIds,
  getVisibleTodos,
  hasTodosToSettle,
  isTodoExpanded,
  splitFinishedTodos,
  VISIBLE_ROWS_STEP,
} from '../utils/todo-group.view-model';
import { MyTodoRow, type MyTodoRowProps } from './my-todo-row';
import { TodoRow } from './todo-row';
import { TodoStamp } from './todo-stamp';

/** 끝낸 줄이 제자리에 머무는 시간. 잘못 눌렀으면 이 사이에 다시 누른다 */
const SETTLE_DELAY_MS = 1100;
const PLUS_ICON_SIZE = 24;
/** 집은 줄의 면과 그림자가 목록 밖으로 나간다 */
const LIST_STYLE = { overflow: 'visible' } as const;

interface TodoGroupProps extends Pick<MyTodoRowProps, 'date'> {
  group: TodoCategoryGroup<TodoCategoryWithCount>;
  /** 처음에 그릴 줄 수. 나머지는 첫 화면이 보인 뒤에 이어 그린다 */
  initialRowCount: number;
  onRowHeldChange: (isHeld: boolean) => void;
}

/** 카테고리 하나의 할 일. 남은 줄은 끌어 옮기고, 끝낸 줄은 잠깐 뒤 아래로 내려간다 */
export function TodoGroup({ group, date, initialRowCount, onRowHeldChange }: TodoGroupProps) {
  const { t } = useTranslation('todo');
  const { category, todos } = group;
  // `useMutation`이 주는 객체는 렌더마다 새것이라 통째로 쓰면 옮기는 함수를 받는 모든 줄이 다시 그려진다
  const {
    mutate: reorderTodo,
    isPending: isReordering,
    error: reorderError,
  } = useMutation(useReorderTodoMutationOptions());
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
    isPending: isReordering,
    error: reorderError,
    getItemId: (todo) => todo.id,
    isOptimistic: (todo) => TodoPolicy.isOptimisticTodo(todo),
    onReorder: ({ instruction: { movedId, targetId, position }, items: reorderedTodos }) => {
      reorderTodo({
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
      <TodoGroup.Header category={category} date={date} />
      <Box className="pl-4">
        <NestedReorderableList
          {...reorderableList}
          style={LIST_STYLE}
          // 켜지 않으면 React Native가 렌더마다 행 함수를 새로 만들어 모든 행이 다시 그려진다
          strictMode
          scrollEnabled={false}
          // 탭 막대에 가린 자리까지 끌지 않아도 스크롤이 시작된다
          autoscrollThresholdOffset={{ end: tabBarInset }}
          initialNumToRender={drawnTodos.length}
          keyExtractor={(todo) => String(todo.id)}
          renderItem={({ item, index }) => (
            <DraggableTodoRow
              todo={item}
              date={date}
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
}

/** 그림을 누르면 카테고리를 고치고, 이름을 누르면 할 일을 더한다 */
function TodoGroupHeader({ category, date }: TodoGroupHeaderProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const isOptimistic = TodoCategoryPolicy.isOptimisticCategory(category);

  return (
    <HStack align="center" className="pl-1" style={{ minHeight: TODO_FIRST_LINE_HEIGHT_PT.md }}>
      <IconButton
        accessibilityLabel={t('list.editCategory', { name: category.name })}
        icon={<CategoryIcon icon={TodoCategoryPolicy.getIcon(category)} color={category.color} />}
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
        className="min-h-11 flex-1 flex-row items-center gap-1.5 pr-4"
        accessibilityRole="button"
        accessibilityLabel={t('list.addToCategory', { name: category.name })}
        isDisabled={isOptimistic}
        onPress={() => push({ pathname: '/todo/new', params: { date, categoryId: category.id } })}
        testID={`todo-add-${category.id}`}
      >
        <Text size="b1" weight="bold" numberOfLines={1} className="shrink">
          {category.name}
        </Text>
        <PlusIcon
          width={fontScaledSize(PLUS_ICON_SIZE)}
          height={fontScaledSize(PLUS_ICON_SIZE)}
          colorClassName="text-muted"
          faceColorClassName="text-default"
        />
      </PressableFeedback>
    </HStack>
  );
}
TodoGroup.Header = TodoGroupHeader;

interface TodoGroupLoadingProps {
  rowCount: number;
  /** 카테고리를 먼저 받았으면 그림과 이름은 바로 보인다 */
  category?: TodoCategoryWithCount;
}

function TodoGroupLoading({ rowCount, category }: TodoGroupLoadingProps) {
  return (
    <Box>
      <HStack
        align="center"
        className="pl-3"
        gap={8}
        style={{ minHeight: TODO_FIRST_LINE_HEIGHT_PT.md }}
      >
        {category == null ? (
          <>
            <Skeleton className="size-7 rounded-full" />
            <TextSkeleton size="b1" className="w-12" />
          </>
        ) : (
          <>
            <CategoryIcon icon={TodoCategoryPolicy.getIcon(category)} color={category.color} />
            <Text size="b1" weight="bold" numberOfLines={1} className="shrink">
              {category.name}
            </Text>
          </>
        )}
      </HStack>
      <Box className="pl-4">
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
  isExpanded,
  onExpandedChange,
  shouldTakeFocus = false,
  isFirst,
  isLast,
  onMove,
}: DraggableTodoRowProps) {
  const drag = useReorderableDrag();
  const moveActions = useMoveItemActions({ id: todo.id, isFirst, isLast, onMove });

  return (
    <LiftedRow className="right-1 -left-2">
      {/* 받은 값을 하나씩 적어야 바뀐 것이 없는 줄이 다시 그려지지 않는다 */}
      <MyTodoRow
        todo={todo}
        date={date}
        isExpanded={isExpanded}
        onExpandedChange={onExpandedChange}
        shouldTakeFocus={shouldTakeFocus}
        onLongPress={drag}
        moveActions={moveActions}
      />
    </LiftedRow>
  );
}

/** 내려온 줄은 미끄러지지 않고 나타난다. 위 목록과 부모가 달라 이어서 움직일 수 없다 */
const SETTLED_ANIMATION = {
  full: { entering: FadeIn.duration(ANIMATION.durationMs.normal) },
  light: { entering: FadeIn.duration(ANIMATION.durationMs.fast) },
  still: {},
} as const satisfies Record<EffectLevel, { entering?: FadeIn }>;

interface FinishedTodosProps extends Pick<MyTodoRowProps, 'date' | 'onExpandedChange'> {
  todos: Todo[];
  expandedById: Readonly<Record<number, boolean>>;
}

/** 카테고리 아래로 내려간 끝낸 할 일. 순서를 옮기지 않아 끌기 목록 밖의 평범한 줄이다 */
function FinishedTodos({ todos, expandedById, ...rowProps }: FinishedTodosProps) {
  const { t } = useTranslation('todo');
  const effectLevel = useEffectLevel();
  const [foldedIds] = useState(() => getFoldedTodoIds(todos));
  const [foldedTodos, settledTodos] = partition(todos, (todo) => foldedIds.has(todo.id));
  const { visibleTodos, hiddenTodoCount, firstShownTodoId, hasRevealedTodo, showMore } =
    useVisibleTodos(foldedTodos);
  const [firstFoldedTodo] = foldedTodos;
  const [isOpen, setIsOpen] = useState(false);
  const [wasRevealed, setWasRevealed] = useState(false);

  // 접힌 할 일을 밝히면 그 줄로 스크롤할 수 있게 연다. 그 뒤에는 다시 접을 수 있다
  if (hasRevealedTodo !== wasRevealed) {
    setWasRevealed(hasRevealedTodo);
    setIsOpen(isOpen || hasRevealedTodo);
  }

  return (
    <LayoutAnimationConfig skipEntering>
      {settledTodos.map((todo) => (
        <Animated.View key={todo.id} {...SETTLED_ANIMATION[effectLevel]}>
          <FinishedTodoRow
            todo={todo}
            isExpanded={isTodoExpanded(todo, expandedById)}
            {...rowProps}
          />
        </Animated.View>
      ))}

      <HeightReveal isOpen={isOpen}>
        {visibleTodos.map((todo) => (
          <FinishedTodoRow
            key={todo.id}
            todo={todo}
            isExpanded={isTodoExpanded(todo, expandedById)}
            shouldTakeFocus={todo.id === firstShownTodoId}
            {...rowProps}
          />
        ))}
        {0 < hiddenTodoCount && (
          <TodoFoldRow label={t('list.showMore', { count: hiddenTodoCount })} onPress={showMore} />
        )}
      </HeightReveal>
      {firstFoldedTodo != null && (
        <TodoFoldRow
          left={isOpen ? undefined : <StampPile color={firstFoldedTodo.category.color} />}
          label={isOpen ? t('list.fold') : t('list.finished', { count: foldedTodos.length })}
          isExpanded={isOpen}
          onPress={() => setIsOpen(!isOpen)}
        />
      )}
    </LayoutAnimationConfig>
  );
}

/** 받은 값을 하나씩 적어, 하나를 체크해도 바뀐 것이 없는 끝낸 줄은 다시 그리지 않는다 */
function FinishedTodoRow({
  todo,
  date,
  isExpanded,
  onExpandedChange,
  shouldTakeFocus = false,
}: MyTodoRowProps) {
  return (
    <MyTodoRow
      todo={todo}
      date={date}
      isExpanded={isExpanded}
      onExpandedChange={onExpandedChange}
      shouldTakeFocus={shouldTakeFocus}
    />
  );
}

const CHEVRON_SIZE = 18;

interface TodoFoldRowProps {
  left?: ReactNode;
  label: string;
  isExpanded?: boolean;
  onPress: () => void;
}

function TodoFoldRow({ left, label, isExpanded, onPress }: TodoFoldRowProps) {
  const fontScaledSize = useFontScaledSize();
  const chevronSize = fontScaledSize(CHEVRON_SIZE);

  return (
    <PressableFeedback
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: isExpanded }}
    >
      <HStack
        gap={TODO_STAMP_GAP_PT}
        align="center"
        style={{ minHeight: TODO_FIRST_LINE_HEIGHT_PT.md }}
      >
        {left ?? (
          <Box
            className={cn('items-center', isExpanded === true ? '-rotate-90' : 'rotate-90')}
            style={{ width: TODO_STAMP_SIZE_PT.md }}
          >
            <ArrowRightIcon width={chevronSize} height={chevronSize} colorClassName="text-muted" />
          </Box>
        )}
        <Text size="b3" weight="semibold" color="muted" className="shrink tabular-nums">
          {label}
        </Text>
      </HStack>
    </PressableFeedback>
  );
}

const PILED_STAMP_COUNT = 3;
const PILED_STAMP_PEEK_PT = 6;

function StampPile({ color }: { color: string }) {
  const sizePt = TODO_STAMP_SIZE_PT.md;

  return (
    <HStack>
      {range(PILED_STAMP_COUNT).map((index) => {
        const isTop = index === PILED_STAMP_COUNT - 1;
        return (
          <Box
            key={index}
            className={cn('rounded-full bg-background', !isTop && 'opacity-55')}
            style={{ marginLeft: index === 0 ? 0 : PILED_STAMP_PEEK_PT - sizePt }}
          >
            {isTop ? (
              <TodoStamp isDone color={color} />
            ) : (
              <ScallopedShape size={sizePt} color={color} />
            )}
          </Box>
        );
      })}
    </HStack>
  );
}

/** 많은 줄을 스무 줄씩 보인다. 접힌 곳의 할 일을 밝히면 거기까지 펴고, 빛이 꺼져도 다시 접지 않는다 */
function useVisibleTodos(todos: Todo[]) {
  const [rowLimit, setRowLimit] = useState(VISIBLE_ROWS_STEP);
  const [revealedRowCount, setRevealedRowCount] = useState(0);
  const [firstShownTodoId, setFirstShownTodoId] = useState<number | null>(null);
  const highlightedRowCount = useHighlightedTodoIndex(todos) + 1;

  if (revealedRowCount < highlightedRowCount) {
    setRevealedRowCount(highlightedRowCount);
  }

  const visibleTodos = getVisibleTodos(todos, { rowLimit, revealedRowCount });

  return {
    visibleTodos,
    hiddenTodoCount: todos.length - visibleTodos.length,
    hasRevealedTodo: 0 < revealedRowCount,
    /** "더 보기"로 새로 보인 첫 할 일. 스크린리더가 버튼 대신 이 줄부터 이어 읽는다 */
    firstShownTodoId,
    showMore: () => {
      setFirstShownTodoId(todos[visibleTodos.length]?.id ?? null);
      setRowLimit((current) => current + VISIBLE_ROWS_STEP);
    },
  };
}

/** 이 목록에서 밝힌 할 일의 자리. 없으면 -1이라 다른 목록의 줄이 밝아져도 다시 그리지 않는다 */
function useHighlightedTodoIndex(todos: readonly Todo[]): number {
  const todoHighlightStore = useTodoHighlightStore();

  return useSyncExternalStore(todoHighlightStore.subscribe, () => {
    const highlightedTodoId = todoHighlightStore.getSnapshot();
    if (highlightedTodoId == null) {
      return -1;
    }
    return todos.findIndex((todo) => todo.id === highlightedTodoId);
  });
}
