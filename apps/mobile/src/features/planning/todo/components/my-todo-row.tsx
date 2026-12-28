import { useTimeFormat } from '@src/features/identity/preference/hooks/use-time-format';
import type { DateKey } from '@src/shared/date/date-key';
import { useAccessibilityFocus } from '@src/shared/hooks/use-accessibility-focus';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMoveItemActions } from '@src/shared/hooks/use-move-item-actions';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { DRAG_PRESS_DELAY_MS, useReorderableList } from '@src/shared/hooks/use-reorderable-list';
import type { MovedPosition, MoveOffset } from '@src/shared/hooks/use-reorderable-list';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  ChatBubbleIcon,
  HeightReveal,
  HStack,
  ICON_COUNT_BUTTON_ICON_SIZE,
  IconButton,
  IconCountButton,
  MoreIcon,
  LiftedRow,
  PlusIcon,
  Text,
  ThreadLineBranch,
} from '@src/shared/ui';
import {
  getAccessibilityActionProps,
  type NamedAccessibilityAction,
} from '@src/shared/utils/accessibility-actions';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  NestedReorderableList,
  useIsActive,
  useReorderableDrag,
} from 'react-native-reorderable-list';

import { SUB_TODO_THREAD, TODO_STAMP_SIZE_PT } from '../constants/todo-row.constants';
import { type SubTodo, SubTodoPolicy } from '../domains/sub-todo.model';
import { type Todo, TodoPolicy } from '../domains/todo.model';
import { useIsPushOff } from '../hooks/use-is-push-off';
import { useIsTodoHighlighted } from '../hooks/use-is-todo-highlighted';
import { useOpenFeedTodoDetail } from '../hooks/use-open-feed-todo-detail';
import { useRevealTodoRow } from '../hooks/use-todo-reveal';
import { useToggleTodoWithReviewMutationOptions } from '../hooks/use-toggle-todo-with-review-mutation-options';
import {
  useReorderSubTodosMutationOptions,
  useToggleSubTodoMutationOptions,
} from '../queries/sub-todo.mutations';
import { getTodoRowLabel } from '../utils/todo-row.view-model';
import { formatTodoTime } from '../utils/todo-time.view-model';
import { SubTodoTrunk } from './sub-todo-trunk';
import { TODO_ROW_ACCESSIBILITY_ACTION, TodoRow } from './todo-row';
import { TodoStamp } from './todo-stamp';

const MORE_ICON_SIZE = 20;

export interface MyTodoRowProps {
  todo: Todo;
  /** 보고 있는 날짜. 여러 날 할 일은 시작일이 아니라 이 날짜 목록을 고친다 */
  date: DateKey;
  isExpanded: boolean;
  onExpandedChange: (todoId: number, isExpanded: boolean) => void;
  /** "더 보기"로 새로 보인 첫 줄이라 스크린리더 초점을 받는다 */
  shouldTakeFocus?: boolean;
  /** 아래 둘은 끌 수 있는 목록 안의 줄에만 온다. 끝낸 할 일 묶음의 줄에는 없다 */
  onLongPress?: () => void;
  moveActions?: NamedAccessibilityAction[];
}

/** 내 할 일 한 줄과 거기 매달린 하위 할 일. 줄을 누르면 펼치고, 댓글과 더 보기는 따로 누른다 */
export function MyTodoRow({
  todo,
  date,
  isExpanded,
  onExpandedChange,
  shouldTakeFocus = false,
  onLongPress,
  moveActions = [],
}: MyTodoRowProps) {
  const { t, i18n } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const dateFormatContext = useDateFormatContext();
  const timeFormat = useTimeFormat();
  const openDetailOnce = useNavigationTap(useOpenFeedTodoDetail());
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const isHighlighted = useIsTodoHighlighted(todo.id);
  const rowRef = useRevealTodoRow(isHighlighted);
  useAccessibilityFocus(rowRef, shouldTakeFocus);
  const isPushOff = useIsPushOff();
  const toggleTodo = useMutation(useToggleTodoWithReviewMutationOptions());

  const isOptimistic = TodoPolicy.isOptimisticTodo(todo);
  const timeLabel = formatTodoTime(todo, timeFormat, dateFormatContext);
  const isReminderSilent = TodoPolicy.isReminderSilent(todo, isPushOff);

  const openDetail = () => openDetailOnce(todo.id);

  const openActions = () =>
    push({ pathname: '/todo/[todoId]/actions', params: { todoId: todo.id, date } });

  const toggleCompleted = () =>
    toggleTodo.mutate({ todoId: todo.id, body: { completed: !todo.completed }, date });

  /** 행이 하나의 접근성 요소로 읽히므로 안쪽 체크박스·댓글·더보기를 VoiceOver/TalkBack 동작으로 제공한다. */
  const accessibilityActions = [
    {
      name: TODO_ROW_ACCESSIBILITY_ACTION.toggleCompleted,
      label: t(todo.completed ? 'actions.uncomplete' : 'actions.complete'),
      onAction: toggleCompleted,
    },
    {
      name: TODO_ROW_ACCESSIBILITY_ACTION.comments,
      label: t('detail.open'),
      onAction: openDetail,
    },
    { name: TODO_ROW_ACCESSIBILITY_ACTION.more, label: t('actions.more'), onAction: openActions },
    ...moveActions,
  ];

  return (
    <>
      <Box testID={`todo-${todo.completed ? 'completed' : 'incomplete'}-${todo.id}`}>
        <SubTodoTrunk isVisible={isExpanded} todo={todo} />
        <TodoRow
          ref={rowRef}
          testID={`todo-row-${todo.id}`}
          accessibilityLabel={getTodoRowLabel(todo, {
            timeLabel,
            isReminderSilent,
            language: i18n.language,
          })}
          accessibilityState={{ expanded: isExpanded, disabled: isOptimistic }}
          {...getAccessibilityActionProps(isOptimistic ? [] : accessibilityActions)}
          isHighlighted={isHighlighted}
          left={
            <TodoRow.Checkbox
              testID={`todo-checkbox-${todo.id}`}
              priority={todo.priority}
              color={todo.category.color}
              accessibilityLabel={todo.title}
              isSelected={todo.completed}
              onSelectedChange={isOptimistic ? undefined : toggleCompleted}
              isDisabled={toggleTodo.isPending}
            />
          }
          contents={
            <>
              <TodoRow.Label isCompleted={todo.completed}>{todo.title}</TodoRow.Label>
              <TodoRow.MetaLine
                todo={todo}
                timeLabel={timeLabel}
                isReminderSilent={isReminderSilent}
                isExpanded={isExpanded}
              />
            </>
          }
          right={
            <HStack align="center">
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
                onPress={isOptimistic ? undefined : openDetail}
                accessibilityRole="button"
                accessibilityLabel={t('detail.open')}
              />
              <IconButton
                accessibilityLabel={t('actions.more')}
                icon={
                  <MoreIcon
                    width={fontScaledSize(MORE_ICON_SIZE)}
                    height={fontScaledSize(MORE_ICON_SIZE)}
                    colorClassName="text-muted"
                  />
                }
                onPress={isOptimistic ? undefined : openActions}
                testID={`todo-more-${todo.id}`}
              />
            </HStack>
          }
          onPress={() => onExpandedChange(todo.id, !isExpanded)}
          onLongPress={onLongPress}
          delayLongPress={DRAG_PRESS_DELAY_MS}
          isDisabled={isOptimistic}
        />
      </Box>
      <HeightReveal isOpen={isExpanded}>
        <SubTodos todo={todo} date={date} />
      </HeightReveal>
    </>
  );
}

/** 집은 줄의 그림자가 목록 밖으로 나간다 */
const LIST_STYLE = { overflow: 'visible' } as const;

interface SubTodosProps {
  todo: Todo;
  /** 보고 있는 날짜 */
  date: DateKey;
}

/** 펼친 할 일의 하위 할 일. 펼칠 때만 그려 접힌 줄은 저장과 끌기를 준비하지 않는다 */
function SubTodos({ todo, date }: SubTodosProps) {
  const router = useRouter();
  const push = useNavigationTap(router.push);
  // `useMutation`이 주는 객체는 렌더마다 새것이라 통째로 쓰면 옮기는 함수를 받는 모든 줄이 다시 그려진다
  const {
    mutate: reorderSubTodos,
    isPending: isReordering,
    error: reorderError,
  } = useMutation(useReorderSubTodosMutationOptions());
  const { moveItem, ...reorderableList } = useReorderableList({
    items: todo.subTodos,
    isPending: isReordering,
    error: reorderError,
    getItemId: (subTodo) => subTodo.id,
    isOptimistic: (subTodo) => SubTodoPolicy.isOptimisticSubTodo(subTodo),
    onReorder: ({ items: reorderedSubTodos }) => {
      reorderSubTodos({
        todoId: todo.id,
        subTodoIds: reorderedSubTodos.map((subTodo) => subTodo.id),
        date,
      });
    },
  });
  const canAddSubTodo = SubTodoPolicy.canAddSubTodo(todo.subTodos);
  const lastIndex = todo.subTodos.length - 1;
  const lastDoneIndex = reorderableList.data.findLastIndex((subTodo) => subTodo.completed);

  const openSubTodoCreate = () =>
    push({ pathname: '/todo/[todoId]/sub-todos/new', params: { todoId: todo.id, date } });

  return (
    <>
      <NestedReorderableList
        {...reorderableList}
        style={LIST_STYLE}
        // 켜지 않으면 React Native가 렌더마다 행 함수를 새로 만들어 모든 행이 다시 그려진다
        strictMode
        scrollEnabled={false}
        keyExtractor={(subTodo) => String(subTodo.id)}
        renderItem={({ item, index }) => (
          <SubTodoRow
            todo={todo}
            subTodo={item}
            date={date}
            isFirst={index === 0}
            isLast={index === lastIndex}
            hasMore={canAddSubTodo || index < lastIndex}
            hasDoneBelow={index < lastDoneIndex}
            onMove={moveItem}
          />
        )}
      />
      {canAddSubTodo && <SubTodoRow.Add onPress={openSubTodoCreate} />}
    </>
  );
}

const SUB_TODO_MORE_ICON_SIZE = 18;
const PLUS_ICON_SIZE = 20;
const { x, toX, y } = SUB_TODO_THREAD;

interface SubTodoRowProps {
  todo: Todo;
  subTodo: SubTodo;
  /** 보고 있는 날짜. 여러 날 할 일은 시작일이 아니라 이 날짜 목록을 고친다 */
  date: DateKey;
  isFirst: boolean;
  isLast: boolean;
  /** 아래에 줄이 더 있어 실이 이어 내려가는지. 추가 줄도 센다 */
  hasMore: boolean;
  /** 더 아래에 끝낸 하위 할 일이 있어 지나가는 실도 물드는지 */
  hasDoneBelow: boolean;
  onMove: (subTodoId: number, offset: MoveOffset) => MovedPosition | null;
}

/** 부모의 실에 매달린 하위 할 일. 줄 어디를 눌러도 체크되고, 길게 누르면 순서를 옮긴다 */
function SubTodoRow({
  todo,
  subTodo,
  date,
  isFirst,
  isLast,
  hasMore,
  hasDoneBelow,
  onMove,
}: SubTodoRowProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const drag = useReorderableDrag();
  const isHeld = useIsActive();
  const toggleSubTodo = useMutation(useToggleSubTodoMutationOptions());

  const { color } = todo.category;
  const isOptimistic = SubTodoPolicy.isOptimisticSubTodo(subTodo);

  const toggleCompleted = () =>
    toggleSubTodo.mutate({
      todoId: todo.id,
      subTodoId: subTodo.id,
      isCompleted: !subTodo.completed,
      date,
    });

  const openActions = () =>
    push({
      pathname: '/todo/[todoId]/sub-todos/[subTodoId]/actions',
      params: { todoId: todo.id, subTodoId: subTodo.id, date },
    });

  const moveActions = useMoveItemActions({ id: subTodo.id, isFirst, isLast, onMove });
  const accessibilityActions = [
    {
      name: TODO_ROW_ACCESSIBILITY_ACTION.toggleCompleted,
      label: t(subTodo.completed ? 'actions.uncomplete' : 'actions.complete'),
      onAction: toggleCompleted,
    },
    { name: TODO_ROW_ACCESSIBILITY_ACTION.more, label: t('actions.more'), onAction: openActions },
    ...moveActions,
  ];

  return (
    <LiftedRow className="left-6">
      {!isHeld && (
        <ThreadLineBranch
          x={x}
          toX={toX}
          y={y}
          color={color}
          isDone={subTodo.completed}
          hasMore={hasMore}
          hasDoneBelow={hasDoneBelow}
        />
      )}
      <TodoRow
        size="sm"
        className="pl-8"
        testID={`sub-todo-checkbox-${subTodo.id}`}
        accessibilityRole="checkbox"
        accessibilityLabel={subTodo.title}
        accessibilityState={{ checked: subTodo.completed, disabled: isOptimistic }}
        {...getAccessibilityActionProps(isOptimistic ? [] : accessibilityActions)}
        left={<TodoStamp size="sm" isDone={subTodo.completed} color={color} />}
        contents={
          <TodoRow.Label size="sm" isCompleted={subTodo.completed}>
            {subTodo.title}
          </TodoRow.Label>
        }
        right={
          <IconButton
            accessibilityLabel={t('actions.more')}
            icon={
              <MoreIcon
                width={fontScaledSize(SUB_TODO_MORE_ICON_SIZE)}
                height={fontScaledSize(SUB_TODO_MORE_ICON_SIZE)}
                colorClassName="text-muted"
              />
            }
            onPress={isOptimistic ? undefined : openActions}
          />
        }
        onPress={toggleCompleted}
        onLongPress={drag}
        delayLongPress={DRAG_PRESS_DELAY_MS}
        isDisabled={isOptimistic}
      />
    </LiftedRow>
  );
}

/** 실의 끝에 달린 추가 줄. 끝낸 것이 아니라 실에 색이 들지 않는다 */
function SubTodoRowAdd({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const stampSize = TODO_STAMP_SIZE_PT.sm;

  return (
    <Box>
      <ThreadLineBranch x={x} toX={toX} y={y} hasMore={false} />
      <TodoRow
        size="sm"
        className="pl-8"
        accessibilityRole="button"
        left={
          <Box
            className="items-center justify-center"
            style={{ width: stampSize, height: stampSize }}
          >
            <PlusIcon
              width={fontScaledSize(PLUS_ICON_SIZE)}
              height={fontScaledSize(PLUS_ICON_SIZE)}
              colorClassName="text-muted"
              faceColorClassName="text-default"
            />
          </Box>
        }
        contents={
          <Text size="b3" color="muted">
            {t('subTodo.addItem')}
          </Text>
        }
        onPress={onPress}
      />
    </Box>
  );
}
SubTodoRow.Add = SubTodoRowAdd;
