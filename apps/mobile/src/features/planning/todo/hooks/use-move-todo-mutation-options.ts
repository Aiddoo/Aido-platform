import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useAppToast } from '@src/shared/ui';
import { mutationOptions, useMutation } from '@tanstack/react-query';

import {
  type UpdateTodoScheduleVariables,
  useRestoreTodoScheduleMutationOptions,
  useUpdateTodoScheduleMutationOptions,
} from '../queries/todo.mutations';
import { formatTodoMovedMessage } from '../utils/todo-period.view-model';

/** 할 일 하나를 다른 날로 옮긴다. 보던 목록에서 줄이 사라지므로 옮긴 날과 되돌리기를 토스트로 보인다 */
export function useMoveTodoMutationOptions() {
  const { t } = useTranslation('common');
  const updateScheduleOptions = useUpdateTodoScheduleMutationOptions();
  // 옵션의 콜백은 시트가 닫혀도 돌아 토스트에서 눌러도 끝까지 간다
  const { mutate: restoreSchedule } = useMutation(useRestoreTodoScheduleMutationOptions());
  const toast = useAppToast();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();

  return mutationOptions({
    ...updateScheduleOptions,
    onSuccess: (moved, variables: UpdateTodoScheduleVariables, onMutateResult, context) => {
      updateScheduleOptions.onSuccess?.(moved, variables, onMutateResult, context);
      const { before } = onMutateResult;
      toast.success(formatTodoMovedMessage(moved, todayKey, dateFormatContext), {
        // 옮기기 전 값을 모르면 되돌릴 수 없다
        action:
          before == null
            ? undefined
            : { label: t('actions.undo'), onPress: () => restoreSchedule({ before, moved }) },
      });
    },
  });
}
