import { useTranslation } from '@src/shared/i18n';
import { useAppToast } from '@src/shared/ui';
import { mutationOptions, useMutation } from '@tanstack/react-query';

import {
  type ChangeTodoCategoryVariables,
  useChangeTodoCategoryMutationOptions,
  useRestoreTodoCategoryMutationOptions,
} from '../queries/todo.mutations';

/** 할 일을 다른 카테고리로 옮긴다. 누르면 바로 옮기므로 옮긴 곳과 되돌리기를 토스트로 보인다 */
export function useMoveTodoCategoryMutationOptions() {
  const { t } = useTranslation(['todo', 'common']);
  const changeCategoryOptions = useChangeTodoCategoryMutationOptions();
  // 옵션의 콜백은 시트가 닫혀도 돌아 토스트에서 눌러도 끝까지 간다
  const { mutate: restoreCategory } = useMutation(useRestoreTodoCategoryMutationOptions());
  const toast = useAppToast();

  return mutationOptions({
    ...changeCategoryOptions,
    onSuccess: (moved, variables: ChangeTodoCategoryVariables, onMutateResult, context) => {
      changeCategoryOptions.onSuccess?.(moved, variables, onMutateResult, context);
      const { before } = onMutateResult;
      // 이후 회차는 저마다 다른 카테고리였을 수 있어 하나로 되돌리지 않는다
      const canUndo = before != null && variables.scope !== 'THIS_AND_FOLLOWING';
      toast.success(t('toast.movedToCategory', { name: moved.category.name }), {
        action: canUndo
          ? {
              label: t('common:actions.undo'),
              onPress: () => restoreCategory({ before, moved }),
            }
          : undefined,
      });
    },
  });
}
