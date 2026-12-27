import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { Box, HStack, isShortWindow, Text, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useId } from 'react';
import Animated, { ZoomIn } from 'react-native-reanimated';
import Svg, { Defs, Line, LinearGradient, Rect, Stop } from 'react-native-svg';
import { match } from 'ts-pattern';

import type { RepeatPreview } from '../domains/todo-repeat.model';
import {
  getRepeatPreviewDayCount,
  getRepeatPreviewLine,
  type RepeatPreviewDay,
  type RepeatThread,
} from '../utils/todo-repeat-picker.view-model';

const THREAD_WIDTH = 2;
const KNOT_STEP_MS = 60;

interface TodoRepeatPreviewProps {
  /** 요일을 다 껐으면 null이다. 자리는 그대로 두어 아래 칸이 밀리지 않게 한다 */
  preview: RepeatPreview | null;
}

/** 앞으로 반복될 날을 실에 꿴 매듭으로 보인다. 낮은 창에서는 날짜 한 줄만 남긴다 */
export function TodoRepeatPreview({ preview }: TodoRepeatPreviewProps) {
  const todayKey = useTodayKey();
  const appWindow = useAppWindow();
  const fontScaleRatio = useFontScaleRatio();
  const dateFormatContext = useDateFormatContext();
  const isShort = isShortWindow(appWindow);

  if (preview == null || preview.dateKeys.length === 0) {
    return (
      <Box className={cn('justify-center', isShort ? 'min-h-5' : 'min-h-17')}>
        <Thread kind="dotted" />
      </Box>
    );
  }

  const { days, accessibilityLabel } = getRepeatPreviewLine(
    preview,
    {
      dayCount: getRepeatPreviewDayCount(appWindow.width, fontScaleRatio),
      todayDateKey: todayKey,
    },
    dateFormatContext,
  );

  if (isShort) {
    return (
      <Text
        size="b4"
        color="muted"
        align="center"
        numberOfLines={1}
        accessibilityLabel={accessibilityLabel}
        className="min-h-5 tabular-nums"
      >
        {days.map(({ label }) => label).join(' · ')}
      </Text>
    );
  }

  return (
    <HStack accessible accessibilityLabel={accessibilityLabel} className="min-h-17">
      {days.map((day, index) => (
        <TodoRepeatPreview.Item key={day.dateKey} day={day} index={index} />
      ))}
    </HStack>
  );
}

interface TodoRepeatPreviewItemProps {
  day: RepeatPreviewDay;
  index: number;
}

/** 매듭 하나와 양옆 실 반 토막. 폭을 재지 않고 칸끼리 맞닿아 한 줄로 이어진다 */
function TodoRepeatPreviewItem({ day, index }: TodoRepeatPreviewItemProps) {
  const { t } = useTranslation('todo');
  const isStill = useEffectLevel() === 'still';

  return (
    <VStack align="center" className="flex-1">
      <HStack align="center" className="h-6 self-stretch">
        <Box className="flex-1">
          <Thread kind={day.before} />
        </Box>
        <Box className="flex-1">
          <Thread kind={day.after} />
        </Box>
        <Box className="absolute inset-0 items-center justify-center">
          {/* 같은 날은 그대로 있고 새로 생긴 날만 앞에서부터 맺힌다 */}
          <Animated.View entering={isStill ? undefined : ZoomIn.delay(index * KNOT_STEP_MS)}>
            <Box className={cn('rounded-full bg-accent', day.isLast ? 'size-5' : 'size-3')} />
          </Animated.View>
        </Box>
      </HStack>
      <Text size="b4" weight="bold" numberOfLines={1} className="tabular-nums">
        {day.label}
      </Text>
      {day.isLast ? (
        <Text size="e1" weight="bold" color="accent" numberOfLines={1}>
          {t('picker.repeatLast')}
        </Text>
      ) : (
        <Text size="e1" color={day.dayOfWeekColor} numberOfLines={1}>
          {day.dayOfWeekLabel}
        </Text>
      )}
    </VStack>
  );
}
TodoRepeatPreview.Item = TodoRepeatPreviewItem;

function Thread({ kind }: { kind: RepeatThread }) {
  const gradientId = useId();
  const color = useResolvedColor('text-accent');

  return match(kind)
    .with('none', () => null)
    .with('solid', () => <Box className="bg-accent" style={{ height: THREAD_WIDTH }} />)
    .with('dotted', () => (
      <Svg width="100%" height={THREAD_WIDTH}>
        <Line
          x1="0"
          y1={THREAD_WIDTH / 2}
          x2="100%"
          y2={THREAD_WIDTH / 2}
          stroke={color}
          strokeWidth={THREAD_WIDTH}
          strokeDasharray="2 5"
        />
      </Svg>
    ))
    .with('fading', () => (
      <Svg width="100%" height={THREAD_WIDTH}>
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset={0} stopColor={color} stopOpacity={1} />
            <Stop offset={1} stopColor={color} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height={THREAD_WIDTH} fill={`url(#${gradientId})`} />
      </Svg>
    ))
    .exhaustive();
}
