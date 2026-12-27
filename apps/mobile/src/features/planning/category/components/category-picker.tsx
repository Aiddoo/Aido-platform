import { useTranslation } from '@src/shared/i18n';
import { QueryErrorFallback, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { Skeleton } from 'heroui-native';

import type { FilterTodoCategory } from '../domains/todo-categories.model';
import { TodoCategoryPolicy } from '../domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '../queries/todo-category.queries';
import { CategoryIcon } from './category-icon';
import { PickerChoice } from './picker-choice';

const LOADING_ROW_COUNT = 3;

interface CategoryPickerProps {
  value: number;
  onChange: (categoryId: number) => void;
  /** 보일 카테고리. 지우는 카테고리의 할 일을 옮길 곳을 고를 때 옮길 수 있는 곳만 남긴다 */
  filters?: FilterTodoCategory;
}

/** 제목과 카테고리 목록. 닫기 버튼이 있는 머리를 따로 두는 시트는 `CategoryPicker.Choices`만 쓴다 */
export function CategoryPicker(props: CategoryPickerProps) {
  const { t } = useTranslation('todo');

  return (
    <VStack gap={8}>
      <Text size="b1" weight="bold" align="center" accessibilityRole="header">
        {t('category.select')}
      </Text>
      <CategoryPicker.Choices {...props} />
    </VStack>
  );
}

CategoryPicker.Error = QueryErrorFallback;

function CategoryPickerLoading() {
  return (
    <VStack gap={8}>
      <TextSkeleton size="b1" className="w-24 self-center" />
      <CategoryPicker.Choices.Loading />
    </VStack>
  );
}
CategoryPicker.Loading = CategoryPickerLoading;

/** 누르면 바로 정해지는 카테고리 목록 */
function CategoryPickerChoices({ value, onChange, filters }: CategoryPickerProps) {
  const {
    data: { categories },
  } = useSuspenseQuery(useGetTodoCategoriesQueryOptions({ filters }));

  return (
    <VStack accessibilityRole="radiogroup">
      {categories.map((category) => (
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
          isSelected={category.id === value}
          isDisabled={TodoCategoryPolicy.isOptimisticCategory(category)}
          onPress={() => onChange(category.id)}
        />
      ))}
    </VStack>
  );
}

function CategoryPickerChoicesLoading() {
  return (
    <VStack>
      {range(LOADING_ROW_COUNT).map((index) => (
        <PickerChoice.Loading key={index} icon={<Skeleton className="size-6 rounded-full" />} />
      ))}
    </VStack>
  );
}
CategoryPickerChoices.Loading = CategoryPickerChoicesLoading;
CategoryPicker.Choices = CategoryPickerChoices;
