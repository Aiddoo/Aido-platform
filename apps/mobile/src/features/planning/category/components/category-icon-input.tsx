import { TODO_CATEGORY_ICONS, type TodoCategoryIcon } from '@aido/api/vocabulary';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import { RadioGroup } from 'heroui-native';
import type { ComponentProps } from 'react';
import Svg from 'react-native-svg';

import { getCategoryIconColor } from '../utils/category-color.view-model';
import { CATEGORY_ICON_VIEW_SIZE } from '../utils/category-icon.geometry';
import { CategoryIconPaths } from './category-icon-paths';
import { CategoryOptionGroup } from './category-option-group';

const ICON_SIZE_PT = 28;

interface CategoryIconInputProps extends Omit<
  ComponentProps<typeof RadioGroup>,
  'children' | 'value' | 'onValueChange'
> {
  /** 아직 고르지 않았으면 null이다 */
  value: TodoCategoryIcon | null;
  onChange: (icon: TodoCategoryIcon) => void;
  /** 고른 칸을 채우는 카테고리 색 */
  color: string;
}

export function CategoryIconInput({ value, onChange, color, ...props }: CategoryIconInputProps) {
  const { t } = useTranslation('todo');
  const inkColor = useResolvedColor('text-foreground');
  const optionColor = useResolvedColor('text-default');

  return (
    <CategoryOptionGroup options={TODO_CATEGORY_ICONS} value={value} onChange={onChange} {...props}>
      {(icon) => (
        <RadioGroup.Item
          value={icon}
          testID={`category-icon-option-${icon}`}
          accessibilityLabel={t(`category.icon.${icon}`)}
          className="h-12 justify-center rounded-field"
          style={{ backgroundColor: icon === value ? color : optionColor }}
        >
          <Svg
            width={ICON_SIZE_PT}
            height={ICON_SIZE_PT}
            viewBox={`0 0 ${CATEGORY_ICON_VIEW_SIZE} ${CATEGORY_ICON_VIEW_SIZE}`}
          >
            <CategoryIconPaths
              icon={icon}
              paints={
                icon === value
                  ? { ink: getCategoryIconColor(color), hole: color }
                  : { ink: inkColor, hole: optionColor }
              }
            />
          </Svg>
        </RadioGroup.Item>
      )}
    </CategoryOptionGroup>
  );
}
