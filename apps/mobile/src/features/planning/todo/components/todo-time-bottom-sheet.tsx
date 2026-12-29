import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { RouteBottomSheet } from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';
import { isEqual } from 'es-toolkit';
import type { ComponentProps } from 'react';

import { hasTimedReminder } from '../domains/todo-reminder.model';
import { affectsFollowingOccurrences, type TodoUpdateScope } from '../domains/todo-repeat.model';
import { findScheduledTime } from '../domains/todo-schedule.model';
import { TodoPolicy } from '../domains/todo.model';
import { useSelectTodoScope } from '../hooks/use-select-todo-scope';
import { useSuspenseSheetTodo } from '../hooks/use-suspense-sheet-todo';
import { useUpdateTodoScheduleMutationOptions } from '../queries/todo.mutations';
import { TodoScopeStep } from './todo-scope-step';
import { TodoTimePicker } from './todo-time-picker';

interface TodoTimeBottomSheetProps extends Omit<
  ComponentProps<typeof RouteBottomSheet>,
  'fallbackHref' | 'loading' | 'children'
> {
  /** 종일이 아닌 시각을 저장한 뒤 불린다. 알림 권한은 위층 기능이라 route가 넘긴다 */
  onTimeScheduled?: () => void;
}

export function TodoTimeBottomSheet({ onTimeScheduled, ...props }: TodoTimeBottomSheetProps) {
  return (
    <RouteBottomSheet
      {...props}
      hasFixedHeader
      fallbackHref="/feed"
      loading={<TodoTimeBottomSheet.Loading />}
    >
      {(sheet) => (
        <TodoTimeBottomSheet.TimeForm
          onClose={() => sheet.close()}
          onTimeScheduled={onTimeScheduled}
        />
      )}
    </RouteBottomSheet>
  );
}

function TodoTimeBottomSheetTimeForm({
  onClose,
  onTimeScheduled,
}: {
  onClose: () => void;
  onTimeScheduled: TodoTimeBottomSheetProps['onTimeScheduled'];
}) {
  const { timezone } = useDateFormatContext();
  const todo = useSuspenseSheetTodo({ onMissing: onClose });
  const updateSchedule = useMutation(useUpdateTodoScheduleMutationOptions());
  const scopeSelector = useSelectTodoScope();
  const { selectEditScope } = scopeSelector;

  if (todo == null) {
    return null;
  }

  const localTime = TodoPolicy.findLocalTime(todo, timezone);

  return (
    <TodoScopeStep request={scopeSelector.scopeRequest} onChange={scopeSelector.settleScope}>
      <TodoTimePicker
        startDate={todo.startDate}
        isRecurring={TodoPolicy.hasRepeatRule(todo)}
        value={{
          scheduledTime: localTime,
          isAllDay: todo.isAllDay,
          reminderMinutes: todo.reminderMinutes,
        }}
        onCancel={onClose}
        isConfirmDisabled={updateSchedule.isPending}
        onChange={async ({ scheduledTime, isAllDay, reminderMinutes }) => {
          const remindersChanged = !isEqual(todo.reminderMinutes, reminderMinutes);
          const timeChanged = TodoPolicy.hasTimeChanged(
            todo,
            { isAllDay, scheduledTime },
            timezone,
          );
          if (!remindersChanged && !timeChanged) {
            onClose();

            return;
          }
          const saveTime = (scope?: TodoUpdateScope) =>
            updateSchedule.mutate(
              {
                todoId: todo.id,
                ...(scope != null && { scope }),
                input: {
                  startDate: todo.startDate,
                  endDate: todo.endDate,
                  ...((timeChanged || !affectsFollowingOccurrences(scope)) && {
                    scheduledTime: findScheduledTime(isAllDay, scheduledTime),
                    isAllDay,
                  }),
                  ...(remindersChanged && { reminderMinutes }),
                },
              },
              // 실패하면 시트를 남겨 고른 시간으로 다시 저장할 수 있게 한다
              {
                onSuccess: () => {
                  onClose();
                  if (hasTimedReminder({ isAllDay, scheduledTime, reminderMinutes })) {
                    onTimeScheduled?.();
                  }
                },
              },
            );
          if (!TodoPolicy.hasRepeatRule(todo)) {
            saveTime();

            return;
          }
          const scope = await selectEditScope(todo.startDate);
          // 범위 선택에서 시트를 닫거나 뒤로 가면 취소다
          if (scope == null) {
            return;
          }
          saveTime(scope);
        }}
      />
    </TodoScopeStep>
  );
}
TodoTimeBottomSheet.TimeForm = TodoTimeBottomSheetTimeForm;

TodoTimeBottomSheet.Loading = TodoTimePicker.Loading;
