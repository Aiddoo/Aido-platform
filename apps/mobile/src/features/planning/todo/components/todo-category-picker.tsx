import { CategoryPicker } from '@src/features/planning/category/components/category-picker';
import { useTranslation } from '@src/shared/i18n';
import { SheetHeaderLayout } from '@src/shared/ui';
import { useState } from 'react';

import { PickerTitleBar } from './picker-title-bar';

interface TodoCategoryPickerProps {
  value: number;
  onChange: (categoryId: number) => void;
  onCancel: () => void;
}

/** 다른 칩의 고르기처럼 누르면 바로 정해진다 */
export function TodoCategoryPicker({ value, onChange, onCancel }: TodoCategoryPickerProps) {
  const { t } = useTranslation('todo');
  // 시트가 내려가는 동안 누른 줄에 체크가 옮겨 가 보인다
  const [selected, setSelected] = useState(value);

  return (
    <SheetHeaderLayout
      gap={8}
      header={<PickerTitleBar title={t('category.select')} onCancel={onCancel} />}
    >
      <CategoryPicker.Choices
        value={selected}
        onChange={(categoryId) => {
          setSelected(categoryId);
          onChange(categoryId);
        }}
      />
    </SheetHeaderLayout>
  );
}

TodoCategoryPicker.Error = CategoryPicker.Error;

function TodoCategoryPickerLoading() {
  return (
    <SheetHeaderLayout gap={8} header={<PickerTitleBar.Loading />}>
      <CategoryPicker.Choices.Loading />
    </SheetHeaderLayout>
  );
}
TodoCategoryPicker.Loading = TodoCategoryPickerLoading;
