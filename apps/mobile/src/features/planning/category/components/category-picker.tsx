import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { CheckIcon, ListRow, QueryErrorFallback, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { PressableFeedback, RadioGroup, Skeleton } from 'heroui-native';

import type { FilterTodoCategory } from '../domains/todo-categories.model';
import { TodoCategoryPolicy } from '../domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '../queries/todo-category.queries';
import { getCategoryIcon } from '../utils/category-icon.view-model';
import { CategoryIcon } from './category-icon';

const LOADING_ROW_COUNT = 3;

interface CategoryPickerProps {
  value: number;
  onChange: (categoryId: number) => void;
  /** 보일 카테고리. 지우는 카테고리의 할 일을 옮길 곳을 고를 때 옮길 수 있는 곳만 남긴다 */
  filters?: FilterTodoCategory;
}

/** 카테고리 하나를 고르는 목록. 바로 반영할지, 확인 버튼을 둘지는 쓰는 시트가 정한다 */
export function CategoryPicker({ value, onChange, filters }: CategoryPickerProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const {
    data: { categories },
  } = useSuspenseQuery(useGetTodoCategoriesQueryOptions({ filters }));

  return (
    <VStack gap={20}>
      <Text size="b3" weight="semibold">
        {t('category.select')}
      </Text>

      {/* 하나만 고르는 목록이라 스크린 리더에 라디오와 선택 상태로 알린다. 눌림 면은 그대로 둔다 */}
      <RadioGroup
        value={String(value)}
        onValueChange={(next) => {
          const category = categories.find(({ id }) => String(id) === next);
          if (category != null) {
            onChange(category.id);
          }
        }}
        className="gap-2"
      >
        {categories.map((category) => (
          <RadioGroup.Item
            key={category.id}
            value={String(category.id)}
            isDisabled={TodoCategoryPolicy.isOptimisticCategory(category)}
            asChild
          >
            {({ isSelected, isDisabled }) => (
              <PressableFeedback
                testID={`category-select-option-${category.id}`}
                accessibilityLabel={category.name}
                isDisabled={isDisabled}
                // RadioGroup.Item(asChild)의 radio-group__item(가로 줄·가운데·양끝·gap-3)을 덮어 행이 폭을 채운다
                className="flex-col items-stretch justify-start gap-0 rounded-field"
              >
                <PressableFeedback.Highlight className="rounded-field" />
                <ListRow
                  left={
                    <CategoryIcon
                      icon={getCategoryIcon(category)}
                      color={category.color}
                      size="sm"
                    />
                  }
                  contents={<Text size="b3">{category.name}</Text>}
                  right={
                    isSelected ? (
                      <CheckIcon
                        width={fontScaledSize(18)}
                        height={fontScaledSize(18)}
                        colorClassName="text-accent"
                      />
                    ) : undefined
                  }
                  horizontalPadding="medium"
                  className="rounded-field bg-default"
                />
              </PressableFeedback>
            )}
          </RadioGroup.Item>
        ))}
      </RadioGroup>
    </VStack>
  );
}

CategoryPicker.Error = QueryErrorFallback;

function CategoryPickerLoading() {
  return (
    <VStack gap={20}>
      <TextSkeleton size="b3" className="w-24" />
      <VStack gap={8}>
        {range(LOADING_ROW_COUNT).map((index) => (
          <ListRow
            key={index}
            left={<Skeleton className="size-6 rounded-full" />}
            contents={<TextSkeleton size="b3" className="w-24" />}
            horizontalPadding="medium"
            className="rounded-field bg-default"
          />
        ))}
      </VStack>
    </VStack>
  );
}
CategoryPicker.Loading = CategoryPickerLoading;
