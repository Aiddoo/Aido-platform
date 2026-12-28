import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { PickerChoice } from '@src/features/planning/category/components/picker-choice';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { useTranslation } from '@src/shared/i18n';
import { RouteBottomSheet, SheetHeaderLayout, VStack, useAppToast } from '@src/shared/ui';
import { useMutation, useSuspenseQuery, mutationOptions } from '@tanstack/react-query';
import type { ComponentProps } from 'react';

import { affectsFollowingOccurrences } from '../domains/todo-repeat.model';
import { TodoPolicy } from '../domains/todo.model';
import { useSelectTodoScope } from '../hooks/use-select-todo-scope';
import { useSuspenseSheetTodo } from '../hooks/use-suspense-sheet-todo';
import {
  type ChangeTodoCategoryVariables,
  useChangeTodoCategoryMutationOptions,
  useRestoreTodoCategoryMutationOptions,
} from '../queries/todo.mutations';
import { PickerTitleBar } from './picker-title-bar';
import { TodoCategoryPicker } from './todo-category-picker';
import { TodoScopeStep } from './todo-scope-step';

type TodoCategoryBottomSheetProps = Omit<
  ComponentProps<typeof RouteBottomSheet>,
  'fallbackHref' | 'loading' | 'children'
>;

export function TodoCategoryBottomSheet(props: TodoCategoryBottomSheetProps) {
  return (
    <RouteBottomSheet {...props} fallbackHref="/feed" loading={<TodoCategoryBottomSheet.Loading />}>
      {(sheet) => <TodoCategoryBottomSheet.CategoryList onClose={() => sheet.close()} />}
    </RouteBottomSheet>
  );
}

/** 누르면 바로 옮기고 되돌리기를 보인다. 반복 할 일만 옮기기 전에 범위를 묻는다 */
function TodoCategoryBottomSheetCategoryList({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('todo');
  const todo = useSuspenseSheetTodo({ onMissing: onClose });
  const {
    data: { categories },
  } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const moveCategory = useMutation(useMoveTodoCategoryMutationOptions());
  const scopeSelector = useSelectTodoScope();

  if (todo == null) {
    return null;
  }

  const moveTo = async (categoryId: number) => {
    if (categoryId === todo.category.id) {
      onClose();
      return;
    }
    const scope = TodoPolicy.hasRepeatRule(todo)
      ? await scopeSelector.selectEditScope(todo.startDate)
      : 'THIS_ONLY';
    // 범위 고르기에서 시트를 닫거나 뒤로 가면 취소다
    if (scope == null) {
      return;
    }
    moveCategory.mutate(
      {
        todoId: todo.id,
        input: { categoryId },
        ...(TodoPolicy.hasRepeatRule(todo) && { scope }),
      },
      // 실패하면 시트를 남겨 다시 고를 수 있게 한다
      { onSuccess: onClose },
    );
  };

  // 저장하는 동안에는 옮겨 갈 줄이 골라져 보인다
  const selectedCategoryId = moveCategory.isPending
    ? moveCategory.variables.input.categoryId
    : todo.category.id;

  return (
    <TodoScopeStep request={scopeSelector.scopeRequest} onChange={scopeSelector.settleScope}>
      <SheetHeaderLayout
        gap={8}
        header={<PickerTitleBar title={t('actions.changeCategory')} onCancel={onClose} />}
      >
        <VStack accessibilityRole="radiogroup">
          {categories.map((category) => {
            const isSelected = category.id === selectedCategoryId;

            return (
              <PickerChoice
                key={category.id}
                testID={`category-select-option-${category.id}`}
                icon={
                  <CategoryIcon
                    icon={TodoCategoryPolicy.getIcon(category)}
                    color={category.color}
                    size="sm"
                  />
                }
                label={category.name}
                tone="neutral"
                isSelected={isSelected}
                isPending={isSelected && moveCategory.isPending}
                isDisabled={
                  moveCategory.isPending || TodoCategoryPolicy.isOptimisticCategory(category)
                }
                onPress={() => moveTo(category.id)}
              />
            );
          })}
        </VStack>
      </SheetHeaderLayout>
    </TodoScopeStep>
  );
}
TodoCategoryBottomSheet.CategoryList = TodoCategoryBottomSheetCategoryList;

TodoCategoryBottomSheet.Loading = TodoCategoryPicker.Loading;

/** 할 일을 다른 카테고리로 옮긴다. 누르면 바로 옮기므로 옮긴 곳과 되돌리기를 토스트로 보인다 */
function useMoveTodoCategoryMutationOptions() {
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
      const canUndo = before != null && !affectsFollowingOccurrences(variables.scope);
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
