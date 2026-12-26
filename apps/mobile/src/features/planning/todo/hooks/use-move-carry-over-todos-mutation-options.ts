import { useTrack } from '@src/shared/analytics';
import { useTranslation } from '@src/shared/i18n';
import { useAppToast } from '@src/shared/ui';
import { mutationOptions, useMutation } from '@tanstack/react-query';

import {
  type UpdateTodoSchedulesVariables,
  useRestoreTodoSchedulesMutationOptions,
  useUpdateTodoSchedulesMutationOptions,
} from '../queries/todo-schedules.mutations';

/** 어제 남은 할 일을 오늘로 옮기고, 실제로 옮긴 수와 되돌리기를 토스트 하나로 알린다 */
export function useMoveCarryOverTodosMutationOptions() {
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
