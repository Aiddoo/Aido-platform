import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  CheckIcon,
  RouteBottomSheet,
  SettingsListGroup,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { Skeleton, Spinner } from 'heroui-native';
import type { ComponentProps } from 'react';

import { TodoPolicy } from '../domains/todo.model';
import { useMoveTodoCategoryMutationOptions } from '../hooks/use-move-todo-category-mutation-options';
import { useSelectTodoScope } from '../hooks/use-select-todo-scope';
import { useSuspenseSheetTodo } from '../hooks/use-suspense-sheet-todo';
import { TodoScopeStep } from './todo-scope-step';

const CHECK_ICON_SIZE = 20;
const LOADING_ROW_COUNT = 3;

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
  const fontScaledSize = useFontScaledSize();
  const todo = useSuspenseSheetTodo({ onMissing: onClose });
  const {
    data: { categories },
  } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const moveCategory = useMutation(useMoveTodoCategoryMutationOptions());
  const scopeSelector = useSelectTodoScope();
  const checkSize = fontScaledSize(CHECK_ICON_SIZE);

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

  return (
    <TodoScopeStep request={scopeSelector.scopeRequest} onChange={scopeSelector.settleScope}>
      <VStack gap={8}>
        <Text size="t3" weight="bold">
          {t('actions.changeCategory')}
        </Text>
        <SettingsListGroup className="-mx-4 bg-transparent py-0">
          {categories.map((category) => {
            const isCurrent = category.id === todo.category.id;
            const isMovingHere =
              moveCategory.isPending && moveCategory.variables.input.categoryId === category.id;

            return (
              <SettingsListGroup.Item
                key={category.id}
                testID={`category-select-option-${category.id}`}
                icon={
                  <CategoryIcon
                    icon={TodoCategoryPolicy.getIcon(category)}
                    color={category.color}
                  />
                }
                label={category.name}
                accessibilityState={{ selected: isCurrent, busy: isMovingHere }}
                hasArrow={false}
                value={
                  <>
                    {isMovingHere && <Spinner size="sm" />}
                    {isCurrent && !moveCategory.isPending && (
                      <CheckIcon
                        width={checkSize}
                        height={checkSize}
                        colorClassName="text-accent"
                      />
                    )}
                  </>
                }
                isDisabled={
                  moveCategory.isPending || TodoCategoryPolicy.isOptimisticCategory(category)
                }
                onPress={() => moveTo(category.id)}
              />
            );
          })}
        </SettingsListGroup>
      </VStack>
    </TodoScopeStep>
  );
}
TodoCategoryBottomSheet.CategoryList = TodoCategoryBottomSheetCategoryList;

function TodoCategoryBottomSheetLoading() {
  return (
    <VStack gap={8}>
      <TextSkeleton size="t3" className="w-32" />
      <VStack className="-mx-4">
        {range(LOADING_ROW_COUNT).map((index) => (
          <SettingsListGroup.Radio.Loading
            key={index}
            icon={<Skeleton className="size-7 rounded-full" />}
          />
        ))}
      </VStack>
    </VStack>
  );
}
TodoCategoryBottomSheet.Loading = TodoCategoryBottomSheetLoading;
