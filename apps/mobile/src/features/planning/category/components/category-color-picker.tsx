import type { TodoCategoryIcon } from '@aido/api/vocabulary';
import { useLayoutSize } from '@src/shared/hooks/use-layout-size';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useSkiaDensityScale } from '@src/shared/hooks/use-skia-density-scale';
import { useTranslation } from '@src/shared/i18n';
import { Box, Button, getScallopedPath, SCALLOP_VIEW_SIZE, VStack } from '@src/shared/ui';
import { getInkColor } from '@src/shared/utils/ink-color';
import { clamp } from 'es-toolkit';
import { Slider, useSlider } from 'heroui-native';
import { type ComponentProps, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { Canvas, DashPathEffect, Group, LinearGradient, Path, vec } from 'react-native-skia';

import {
  CATEGORY_HUE_MAX,
  getCategoryHexColor,
  getCategoryHueTone,
  getHueTrackColors,
  getToneTrackColors,
} from '../utils/category-color.view-model';
import {
  CATEGORY_ICON_IN_SCALLOP,
  CATEGORY_ICON_PATHS,
  CATEGORY_ICON_VIEW_SIZE,
  type CategoryIconPath,
} from '../utils/category-icon.geometry';
import { COLOR_THREAD, getColorThreadPath } from '../utils/color-thread.geometry';

const TONE_PERCENT_MAX = 100;

interface CategoryColorPickerProps {
  value: string;
  /** "이 색으로"를 누를 때 한 번 온다 */
  onChange: (color: string) => void;
  /** 고르는 색 위에 보일 그림 */
  icon: TodoCategoryIcon;
}

/** 색과 진하기를 밀어 직접 고른다. 미는 동안에는 SharedValue만 바뀐다 */
export function CategoryColorPicker({ value, onChange, icon }: CategoryColorPickerProps) {
  const { t } = useTranslation('todo');
  const [initial] = useState(() => getCategoryHueTone(value));
  const pickedRef = useRef({ ...initial, color: value });
  const color = useSharedValue(value);
  const iconColor = useSharedValue(getInkColor(value));
  const hueColors = useSharedValue(getHueTrackColors(initial.tone));
  const toneColors = useSharedValue(getToneTrackColors(initial.hue));

  const showColor = ({ hue, tone }: { hue: number; tone: number }) => {
    const nextColor = getCategoryHexColor({ hue, tone });
    pickedRef.current = { hue, tone, color: nextColor };
    color.set(nextColor);
    iconColor.set(getInkColor(nextColor));
  };

  const handleHueChange = (hue: number) => {
    showColor({ hue, tone: pickedRef.current.tone });
    toneColors.set(getToneTrackColors(hue));
  };

  const handleToneChange = (tonePercent: number) => {
    const tone = tonePercent / TONE_PERCENT_MAX;
    showColor({ hue: pickedRef.current.hue, tone });
    hueColors.set(getHueTrackColors(tone));
  };

  return (
    <VStack gap={20}>
      <Box className="items-center">
        <ColorPreview icon={icon} color={color} iconColor={iconColor} />
      </Box>
      <VStack gap={8}>
        <ColorThread
          testID="category-hue"
          label={t('category.hue')}
          defaultValue={initial.hue}
          maxValue={CATEGORY_HUE_MAX}
          onChange={handleHueChange}
          colors={hueColors}
          knobColor={color}
        />
        <ColorThread
          testID="category-tone"
          label={t('category.tone')}
          defaultValue={initial.tone * TONE_PERCENT_MAX}
          maxValue={TONE_PERCENT_MAX}
          onChange={handleToneChange}
          colors={toneColors}
          knobColor={color}
        />
      </VStack>
      <Button testID="category-hue-submit" onPress={() => onChange(pickedRef.current.color)}>
        {t('category.useThisColor')}
      </Button>
    </VStack>
  );
}

const PREVIEW_SIZE = 96;
const SCALLOPED_PATH = getScallopedPath();

interface ColorPreviewProps {
  icon: TodoCategoryIcon;
  color: SharedValue<string>;
  iconColor: SharedValue<string>;
}

/** `CategoryIcon`과 같은 그림. 미는 손가락을 React 없이 따라가야 해 Skia로 그린다 */
function ColorPreview({ icon, color, iconColor }: ColorPreviewProps) {
  const densityScale = useSkiaDensityScale();
  const paths: readonly CategoryIconPath[] = CATEGORY_ICON_PATHS[icon];
  const paints = { ink: iconColor, hole: color };

  return (
    <Canvas style={{ width: PREVIEW_SIZE, height: PREVIEW_SIZE }}>
      <Group transform={[{ scale: (densityScale * PREVIEW_SIZE) / SCALLOP_VIEW_SIZE }]}>
        <Path path={SCALLOPED_PATH} color={color} />
        <Group
          transform={[
            { translateX: CATEGORY_ICON_IN_SCALLOP.offset },
            { translateY: CATEGORY_ICON_IN_SCALLOP.offset },
            { scale: CATEGORY_ICON_IN_SCALLOP.size / CATEGORY_ICON_VIEW_SIZE },
          ]}
        >
          {paths.map(({ d, fill, stroke, strokeWidth, strokeLinecap = 'round' }) => (
            <Group key={d}>
              {fill != null && <Path path={d} color={paints[fill]} />}
              {stroke != null && (
                <Path
                  path={d}
                  color={paints[stroke]}
                  style="stroke"
                  strokeWidth={strokeWidth}
                  strokeCap={strokeLinecap}
                  strokeJoin="round"
                />
              )}
            </Group>
          ))}
        </Group>
      </Group>
    </Canvas>
  );
}

interface ColorThreadProps extends Omit<ComponentProps<typeof Slider>, 'children' | 'onChange'> {
  label: string;
  onChange: (value: number) => void;
  /** 실에 앞에서부터 물드는 색 */
  colors: SharedValue<string[]>;
  knobColor: SharedValue<string>;
}

/** 실 한 가닥 위에서 손잡이를 미는 막대 */
function ColorThread({ label, onChange, colors, knobColor, ...props }: ColorThreadProps) {
  return (
    <Slider
      onChange={(next) => {
        const [value] = [next].flat();
        if (value != null) {
          onChange(value);
        }
      }}
      {...props}
    >
      <Slider.Track
        className="bg-transparent"
        style={{ height: COLOR_THREAD.height }}
        background={<ThreadLine colors={colors} />}
      >
        <ThreadKnob label={label} color={knobColor} />
      </Slider.Track>
    </Slider>
  );
}

const TWIST = { width: 7, dash: [2, 6], opacity: 0.4 };

function ThreadLine({ colors }: { colors: SharedValue<string[]> }) {
  const densityScale = useSkiaDensityScale();
  const twistColor = useResolvedColor('text-accent-foreground');
  const [size, handleLayout] = useLayoutSize();
  const width = size?.width ?? 0;
  const path = getColorThreadPath(width);

  return (
    <Box style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={handleLayout}>
      {0 < width && (
        <Canvas style={{ width, height: COLOR_THREAD.height }}>
          <Group
            transform={[{ scale: densityScale }]}
            style="stroke"
            strokeJoin="round"
            strokeCap="round"
          >
            <Path path={path} strokeWidth={COLOR_THREAD.thickness}>
              <LinearGradient
                start={vec(COLOR_THREAD.knobSize / 2, 0)}
                end={vec(width - COLOR_THREAD.knobSize / 2, 0)}
                colors={colors}
              />
            </Path>
            {/* 실의 꼬인 결 */}
            <Path
              path={path}
              color={twistColor}
              opacity={TWIST.opacity}
              strokeWidth={TWIST.width}
              strokeCap="butt"
            >
              <DashPathEffect intervals={TWIST.dash} />
            </Path>
          </Group>
        </Canvas>
      )}
    </Box>
  );
}

/** 스크린리더로 한 번 올리거나 내릴 때 움직이는 폭. 막대 전체에서 차지하는 몫이다 */
const NUDGE_RATIO = 0.03;

function ThreadKnob({ label, color }: { label: string; color: SharedValue<string> }) {
  const { values, minValue, maxValue, updateValue } = useSlider();
  const colorStyle = useAnimatedStyle(() => ({ backgroundColor: color.get() }));

  const nudge = (direction: -1 | 1) => {
    const value = values[0] ?? minValue;
    const distance = (maxValue - minValue) * NUDGE_RATIO;
    updateValue(0, clamp(value + direction * distance, minValue, maxValue));
  };

  return (
    <Slider.Thumb
      accessible
      accessibilityLabel={label}
      // heroui 손잡이는 끌기만 받아, 끌 수 없는 사람이 올리고 내릴 길을 더한다
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) =>
        nudge(nativeEvent.actionName === 'increment' ? 1 : -1)
      }
      className="rounded-full bg-overlay p-1 shadow-md shadow-black/20"
      style={{ width: COLOR_THREAD.knobSize, height: COLOR_THREAD.knobSize }}
    >
      <Animated.View className="flex-1 rounded-full" style={colorStyle} />
    </Slider.Thumb>
  );
}
