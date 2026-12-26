import type { TodoCategoryIcon } from '@aido/api/vocabulary';
import { ScallopedShape } from '@src/shared/ui';
import { getInkColor } from '@src/shared/utils/ink-color';
import { G } from 'react-native-svg';

import { CATEGORY_ICON_IN_SCALLOP, CATEGORY_ICON_VIEW_SIZE } from '../utils/category-icon.geometry';
import { CategoryIconPaths } from './category-icon-paths';

const ICON_SIZE_PT = { sm: 24, md: 28, lg: 76 } as const;

interface CategoryIconProps {
  icon: TodoCategoryIcon;
  /** 사용자가 고른 카테고리 색 */
  color: string;
  size?: keyof typeof ICON_SIZE_PT;
}

/** 카테고리 색을 채운 물결 도장 위의 그림 하나. 장식이라 이름은 옆 글자나 버튼이 말한다 */
export function CategoryIcon({ icon, color, size = 'md' }: CategoryIconProps) {
  return (
    <ScallopedShape size={ICON_SIZE_PT[size]} color={color}>
      <G
        x={CATEGORY_ICON_IN_SCALLOP.offset}
        y={CATEGORY_ICON_IN_SCALLOP.offset}
        scale={CATEGORY_ICON_IN_SCALLOP.size / CATEGORY_ICON_VIEW_SIZE}
      >
        <CategoryIconPaths icon={icon} paints={{ ink: getInkColor(color), hole: color }} />
      </G>
    </ScallopedShape>
  );
}
