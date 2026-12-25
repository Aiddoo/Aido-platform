import type { TodoCategoryIcon } from '@aido/api/vocabulary';
import { Path } from 'react-native-svg';

import { CATEGORY_ICON_PATHS, type CategoryIconPath } from '../utils/category-icon.geometry';

interface CategoryIconPathsProps {
  icon: TodoCategoryIcon;
  /** ink는 그림 색, hole은 바탕이 비치는 자리의 색 */
  paints: Record<NonNullable<CategoryIconPath['fill']>, string>;
}

/** 24×24 좌표의 카테고리 그림. `react-native-svg`의 `Svg`나 `G` 안에 둔다 */
export function CategoryIconPaths({ icon, paints }: CategoryIconPathsProps) {
  const paths: readonly CategoryIconPath[] = CATEGORY_ICON_PATHS[icon];

  return paths.map(({ d, fill, stroke, strokeWidth, strokeLinecap = 'round' }) => (
    <Path
      key={d}
      d={d}
      fill={fill == null ? 'none' : paints[fill]}
      stroke={stroke == null ? 'none' : paints[stroke]}
      strokeWidth={strokeWidth}
      strokeLinecap={strokeLinecap}
      strokeLinejoin="round"
    />
  ));
}
