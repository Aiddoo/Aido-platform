import type { DateKey } from '@src/shared/date/date-key';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMoveItemActions } from '@src/shared/hooks/use-move-item-actions';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { DRAG_PRESS_DELAY_MS } from '@src/shared/hooks/use-reorderable-list';
import type { MovedPosition, MoveOffset } from '@src/shared/hooks/use-reorderable-list';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  IconButton,
  LiftedRow,
  MoreIcon,
  PlusIcon,
  Text,
  ThreadLineBranch,
} from '@src/shared/ui';
import { getAccessibilityActionProps } from '@src/shared/utils/accessibility-actions';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useIsActive, useReorderableDrag } from 'react-native-reorderable-list';

import { SUB_TODO_THREAD, TODO_STAMP_SIZE_PT } from '../constants/todo-row.constants';
import { type SubTodo, SubTodoPolicy } from '../domains/sub-todo.model';
import type { Todo } from '../domains/todo.model';
import { useToggleSubTodoMutationOptions } from '../queries/sub-todo.mutations';
import { TODO_ROW_ACCESSIBILITY_ACTION, TodoRow } from './todo-row';
import { TodoStamp } from './todo-stamp';

const MORE_ICON_SIZE = 18;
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
export function SubTodoRow({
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
                width={fontScaledSize(MORE_ICON_SIZE)}
                height={fontScaledSize(MORE_ICON_SIZE)}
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
