import type { TodoCategoryIcon } from '@aido/api/vocabulary';
import { useTranslation } from '@src/shared/i18n';
import { Box, CheckIcon, IconButton, PlusIcon, useOpenSheet } from '@src/shared/ui';
import { getInkColor } from '@src/shared/utils/ink-color';
import { RadioGroup } from 'heroui-native';
import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, Circle, SweepGradient, vec } from 'react-native-skia';

import { CATEGORY_COLOR_OPTIONS } from '../constants/todo-category.constants';
import { getCategoryIcon } from '../domains/todo-category.model';
import { getHueTrackColors } from '../utils/category-color.view-model';
import { CategoryColorPicker } from './category-color-picker';
import { CategoryOptionGroup } from './category-option-group';

const CHECK_ICON_SIZE = 18;
const PLUS_ICON_SIZE = 24;

interface CategoryColorInputProps extends Omit<
  ComponentProps<typeof RadioGroup>,
  'children' | 'value' | 'onValueChange'
> {
  value: string;
  onChange: (color: string) => void;
  /** 색을 직접 고를 때 그 색 위에 보일 그림. 없으면 이름 없는 카테고리의 그림이다 */
  icon?: TodoCategoryIcon;
  /** 색 고르기 시트가 닫혀 키보드를 돌려줄 때. 이름을 쓰던 시트는 여기서 이름 칸에 포커스한다 */
  onFocusReturn?: () => void;
}

/** 준비한 색에서 고르거나 마지막 칸에서 직접 고른다. 준비한 색이 아니면 마지막 칸이 그 색을 보인다 */
export function CategoryColorInput({
  value,
  onChange,
  icon = getCategoryIcon(''),
  onFocusReturn,
  ...props
}: CategoryColorInputProps) {
  const { t } = useTranslation('todo');
  const openSheet = useOpenSheet();
  const selectedColor = value.toUpperCase();
  const presetColors: readonly string[] = CATEGORY_COLOR_OPTIONS;
  const isOwnColor = !presetColors.includes(selectedColor);

  const openColorPicker = async () => {
    const color = await openSheet<string>(
      (close) => <CategoryColorPicker value={value} onChange={close} icon={icon} />,
      { onFocusReturn },
    );
    if (color != null) {
      onChange(color);
    }
  };

  return (
    <CategoryOptionGroup
      options={CATEGORY_COLOR_OPTIONS}
      value={selectedColor}
      onChange={onChange}
      otherOption={
        <IconButton
          testID="category-own-color"
          accessibilityLabel={
            isOwnColor ? t('category.changeOwnColor') : t('category.pickOwnColor')
          }
          accessibilityState={{ selected: isOwnColor }}
          onPress={openColorPicker}
          icon={
            <Box className="size-10 items-center justify-center">
              <RainbowRing />
              {isOwnColor ? (
                <Box
                  className="size-7 items-center justify-center rounded-full"
                  style={{ backgroundColor: value }}
                >
                  <SelectedMark color={value} />
                </Box>
              ) : (
                <PlusIcon
                  width={PLUS_ICON_SIZE}
                  height={PLUS_ICON_SIZE}
                  colorClassName="text-muted"
                  faceColorClassName="text-default"
                />
              )}
            </Box>
          }
        />
      }
      {...props}
    >
      {(color, index) => (
        <RadioGroup.Item
          value={color}
          accessibilityLabel={t('category.colorOption', {
            index: index + 1,
            total: CATEGORY_COLOR_OPTIONS.length,
          })}
          className="h-11 justify-center"
        >
          <Box
            className="size-10 items-center justify-center rounded-full"
            style={{ backgroundColor: color }}
          >
            {color === selectedColor && <SelectedMark color={color} />}
          </Box>
        </RadioGroup.Item>
      )}
    </CategoryOptionGroup>
  );
}

/** 고른 색 위의 체크. 밝은 색에서는 어두운 톤으로 바뀐다 */
function SelectedMark({ color }: { color: string }) {
  return <CheckIcon width={CHECK_ICON_SIZE} height={CHECK_ICON_SIZE} color={getInkColor(color)} />;
}

const RING = { size: 40, width: 4, tone: 0.42 } as const;
const RING_COLORS = getHueTrackColors(RING.tone);

/** 어떤 색이든 고를 수 있다는 표시 */
function RainbowRing() {
  const center = RING.size / 2;

  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Circle
        cx={center}
        cy={center}
        r={center - RING.width / 2}
        style="stroke"
        strokeWidth={RING.width}
      >
        <SweepGradient c={vec(center, center)} colors={RING_COLORS} />
      </Circle>
    </Canvas>
  );
}
