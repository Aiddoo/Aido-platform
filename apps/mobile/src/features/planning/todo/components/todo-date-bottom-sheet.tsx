import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { RouteBottomSheet } from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';
import { Skeleton } from 'heroui-native';
import type { ComponentProps } from 'react';

import { TodoPolicy } from '../domains/todo.model';
import { useMoveTodoMutationOptions } from '../hooks/use-move-todo-mutation-options';
import { useSuspenseSheetTodo } from '../hooks/use-suspense-sheet-todo';
import { TodoDatePicker } from './todo-date-picker';

type TodoDateBottomSheetProps = Omit<
  ComponentProps<typeof RouteBottomSheet>,
  'fallbackHref' | 'loading' | 'children'
>;

export function TodoDateBottomSheet(props: TodoDateBottomSheetProps) {
  return (
    <RouteBottomSheet {...props} fallbackHref="/feed" loading={<TodoDateBottomSheet.Loading />}>
      {(sheet) => <TodoDateBottomSheet.DateForm onClose={() => sheet.close()} />}
    </RouteBottomSheet>
  );
}

function TodoDateBottomSheetDateForm({ onClose }: { onClose: () => void }) {
  const { timezone } = useDateFormatContext();
  const todo = useSuspenseSheetTodo({ onMissing: onClose });
  const moveTodo = useMutation(useMoveTodoMutationOptions());

  if (todo == null) {
    return null;
  }

  return (
    <TodoDatePicker
      value={todo.startDate}
      onCancel={onClose}
      isConfirmDisabled={moveTodo.isPending}
      onChange={(startDateKey) => {
        // 빠른 날짜 행도 같은 길로 오므로 저장 중에는 다시 보내지 않는다
        if (moveTodo.isPending) {
          return;
        }
        if (startDateKey === todo.startDate) {
          onClose();

          return;
        }
        moveTodo.mutate(
          {
            todoId: todo.id,
            input: {
              ...TodoPolicy.getScheduleValues(todo, timezone),
              startDate: startDateKey,
              endDate: TodoPolicy.findShiftedEndDate(todo, startDateKey),
            },
          },
          // 실패하면 시트를 남겨 고른 날짜로 다시 저장할 수 있게 한다
          { onSuccess: () => onClose() },
        );
      }}
    />
  );
}
TodoDateBottomSheet.DateForm = TodoDateBottomSheetDateForm;

function TodoDateBottomSheetLoading() {
  return <Skeleton className="h-96 w-full rounded-xl" />;
}
TodoDateBottomSheet.Loading = TodoDateBottomSheetLoading;
