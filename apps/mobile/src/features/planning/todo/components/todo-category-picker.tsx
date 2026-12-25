import { CategoryPicker } from '@src/features/planning/category/components/category-picker';
import { useTranslation } from '@src/shared/i18n';
import { Button, VStack } from '@src/shared/ui';
import { Skeleton } from 'heroui-native';
import { useState } from 'react';

interface TodoCategoryPickerProps {
  value: number;
  onChange: (categoryId: number) => void;
}

/** 다른 칩의 고르기처럼 확인을 눌러야 고른 카테고리로 바뀐다 */
export function TodoCategoryPicker({ value, onChange }: TodoCategoryPickerProps) {
  const { t } = useTranslation('todo');
  const [selected, setSelected] = useState(value);

  return (
    <VStack gap={20}>
      <CategoryPicker value={selected} onChange={setSelected} />
      <Button testID="category-select-submit" onPress={() => onChange(selected)}>
        {t('add.submit')}
      </Button>
    </VStack>
  );
}

TodoCategoryPicker.Error = CategoryPicker.Error;

function TodoCategoryPickerLoading() {
  return (
    <VStack gap={20}>
      <CategoryPicker.Loading />
      <Skeleton className="h-12 w-full rounded-field" />
    </VStack>
  );
}
TodoCategoryPicker.Loading = TodoCategoryPickerLoading;
