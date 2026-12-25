import type { TodoCategoryIcon } from '@aido/api/vocabulary';
import { ScallopedShape } from '@src/shared/ui';
import { G, Path } from 'react-native-svg';

import { getCategoryIconColor } from '../utils/category-color.view-model';
import {
  CATEGORY_ICON_PATHS,
  CATEGORY_ICON_VIEW_SIZE,
  type CategoryIconPath,
} from '../utils/category-icon.geometry';

const ICON_SIZE_PT = { sm: 24, md: 36, lg: 76 } as const;
/** 100×100 도장 안에서 그림이 놓이는 자리와 한 변 */
const ICON_IN_SCALLOP = { offset: 19, size: 62 } as const;

interface CategoryIconProps {
  icon: TodoCategoryIcon;
  /** 사용자가 고른 카테고리 색 */
  color: string;
  size?: keyof typeof ICON_SIZE_PT;
}

/** 카테고리 색을 채운 물결 도장 위의 그림 하나. 장식이라 이름은 옆 글자나 버튼이 말한다 */
export function CategoryIcon({ icon, color, size = 'md' }: CategoryIconProps) {
  const paints = { ink: getCategoryIconColor(color), hole: color };
  const paths: readonly CategoryIconPath[] = CATEGORY_ICON_PATHS[icon];

  return (
    <ScallopedShape size={ICON_SIZE_PT[size]} color={color}>
      <G
        x={ICON_IN_SCALLOP.offset}
        y={ICON_IN_SCALLOP.offset}
        scale={ICON_IN_SCALLOP.size / CATEGORY_ICON_VIEW_SIZE}
      >
        {paths.map(({ d, fill, stroke, strokeWidth, strokeLinecap = 'round' }) => (
          <Path
            key={d}
            d={d}
            fill={fill == null ? 'none' : paints[fill]}
            stroke={stroke == null ? 'none' : paints[stroke]}
            strokeWidth={strokeWidth}
            strokeLinecap={strokeLinecap}
            strokeLinejoin="round"
          />
        ))}
      </G>
    </ScallopedShape>
  );
}
