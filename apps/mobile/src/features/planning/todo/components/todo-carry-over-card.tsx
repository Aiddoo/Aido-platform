import { TODO_SCHEDULES_LIMITS } from '@aido/api/vocabulary';
import { useTrack } from '@src/shared/analytics';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { Button, CloseIcon, HeightReveal, HStack, Text, VStack, useAppToast } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useMutation, mutationOptions } from '@tanstack/react-query';
import { take } from 'es-toolkit';
import { CloseButton, Surface } from 'heroui-native';
import { useState } from 'react';

import { type Todo, TodoPolicy } from '../domains/todo.model';
import {
  type UpdateTodoSchedulesVariables,
  useRestoreTodoSchedulesMutationOptions,
  useUpdateTodoSchedulesMutationOptions,
} from '../queries/todo-schedules.mutations';

const CLOSE_ICON_SIZE = 18;
const TITLE_SEPARATOR = ', ';

interface TodoCarryOverCardProps {
  /** 어제 끝내지 못한 할 일. 비면 접힌다 */
  todos: readonly Todo[];
  onDismiss: () => void;
  className?: string;
}

/** 어제 남은 할 일을 오늘로 가져오길 권한다. 그대로 두면 할 일은 어제에 남는다 */
export function TodoCarryOverCard({ todos, onDismiss, className }: TodoCarryOverCardProps) {
  const todayKey = useTodayKey();
  const { trackEvent } = useTrack();
  const moveTodos = useMutation(useMoveCarryOverTodosMutationOptions());

  const moveToToday = useSingleTap(() =>
    moveTodos.mutate({
      moves: take(todos, TODO_SCHEDULES_LIMITS.MAX_TODOS).map((todo) => ({
        before: todo,
        after: TodoPolicy.withDatesMovedTo(todo, todayKey),
      })),
    }),
  );

  // 접히는 동안 빈 목록으로 그리지 않게 마지막으로 보인 할 일을 둔다
  const [shownTodos, setShownTodos] = useState(todos);
  if (0 < todos.length && todos !== shownTodos) {
    setShownTodos(todos);
  }

  const dismiss = () => {
    trackEvent('todo_carry_over_dismissed');
    onDismiss();
  };

  return (
    <HeightReveal isOpen={0 < todos.length}>
      <TodoCarryOverCard.Item
        titles={shownTodos.map((todo) => todo.title)}
        isMoving={moveTodos.isPending}
        onMove={moveToToday}
        onDismiss={dismiss}
        className={className}
      />
    </HeightReveal>
  );
}

interface TodoCarryOverCardItemProps {
  titles: readonly string[];
  isMoving?: boolean;
  onMove: () => void;
  onDismiss: () => void;
  className?: string;
}

/** 저장과 지표를 모르고 받은 제목만 그린다. 새 기능 소개의 예시도 이것을 쓴다 */
function TodoCarryOverCardItem({
  titles,
  isMoving = false,
  onMove,
  onDismiss,
  className,
}: TodoCarryOverCardItemProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();

  return (
    <Surface
      className={cn('flex-row flex-wrap items-center gap-1 py-2 pr-1 pl-4', className)}
      testID="todo-carry-over"
    >
      <VStack flex={1} className="min-w-40" gap={2}>
        <Text size="b2" weight="bold">
          {t('carryOver.title', { count: titles.length })}
        </Text>
        <Text size="b4" color="muted" numberOfLines={1}>
          {titles.join(TITLE_SEPARATOR)}
        </Text>
      </VStack>
      <HStack align="center" className="ml-auto">
        <Button
          size="sm"
          variant="secondary"
          accessibilityLabel={t('carryOver.moveLabel')}
          isLoading={isMoving}
          onPress={onMove}
          testID="todo-carry-over-move"
        >
          {t('carryOver.move')}
        </Button>
        <CloseButton
          variant="ghost"
          className="size-11"
          aria-label={t('carryOver.dismiss')}
          isDisabled={isMoving}
          onPress={onDismiss}
        >
          <CloseIcon
            width={fontScaledSize(CLOSE_ICON_SIZE)}
            height={fontScaledSize(CLOSE_ICON_SIZE)}
            colorClassName="text-muted"
          />
        </CloseButton>
      </HStack>
    </Surface>
  );
}
TodoCarryOverCard.Item = TodoCarryOverCardItem;

/** 어제 남은 할 일을 오늘로 옮기고, 실제로 옮긴 수와 되돌리기를 토스트 하나로 알린다 */
function useMoveCarryOverTodosMutationOptions() {
  const { t } = useTranslation(['todo', 'common']);
  const updateSchedulesOptions = useUpdateTodoSchedulesMutationOptions();
  // 옵션의 콜백은 카드가 사라져도 돌아 토스트에서 눌러도 끝까지 간다
  const { mutate: restoreSchedules } = useMutation(useRestoreTodoSchedulesMutationOptions());
  const toast = useAppToast();
  const { trackEvent } = useTrack();

  return mutationOptions({
    ...updateSchedulesOptions,
    onSuccess: (result, variables: UpdateTodoSchedulesVariables, onMutateResult, context) => {
      updateSchedulesOptions.onSuccess?.(result, variables, onMutateResult, context);
      const { moved } = result;
      if (moved.length === 0) {
        toast.error(t('toast.scheduleUpdateFailed'));
        return;
      }
      trackEvent('todo_carry_over_completed', { todo_count: moved.length });
      toast.success(t('toast.todosMovedToToday', { count: moved.length }), {
        action: {
          label: t('common:actions.undo'),
          onPress: () => restoreSchedules({ moves: moved }),
        },
      });
    },
  });
}
