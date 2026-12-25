import { ANIMATION } from '@src/shared/constants/animation';
import type { DateKey } from '@src/shared/date/date-key';
import { type EffectLevel, useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { isEqual } from 'es-toolkit';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  LayoutAnimationConfig,
  ReduceMotion,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Canvas, Group, mix, Picture, type SkPicture } from 'react-native-skia';
import { scheduleOnUI } from 'react-native-worklets';

import type { CompletionStatus } from '../../domains/daily-completion.model';
import { toRadians } from '../../utils/calendar-completion-mark.geometry';
import { type ShownDay, shouldWind } from '../../utils/calendar-completion-mark.view-model';
import type { PlacedMark } from '../../utils/calendar-grid.geometry';
import {
  type CompletionMarkLook,
  CompletionMarkPictures,
  recordPlacedMarks,
} from './completion-mark-pictures';

/** 고른 날의 실이 감기는 움직임. 메모리가 적은 기기와 동작 줄이기에서는 바뀐 모양만 바로 보인다 */
const HAS_WINDING = { full: true, light: false, still: false } as const satisfies Record<
  EffectLevel,
  boolean
>;
const WINDING_TIMING = {
  duration: ANIMATION.durationMs.slow,
  easing: Easing.out(Easing.cubic),
  reduceMotion: ReduceMotion.System,
};
const APPEARING = FadeIn.duration(ANIMATION.durationMs.normal).reduceMotion(ReduceMotion.System);
const WINDING_START_SCALE = 0.8;
/** 다 끝낸 날의 공만 이만큼 굴러와 제자리에 선다 */
const ROLL_START_DEGREES = {
  untouched: 0,
  partial: 0,
  complete: -206,
} as const satisfies Record<CompletionStatus, number>;

interface CalendarCompletionMarksProps {
  /** 아직 받지 못했으면 없다 */
  placedMarks: readonly PlacedMark[] | undefined;
  scale: number;
  selectedDateKey: DateKey;
}

/** 달력 한 쪽의 완료 표시. 읽어 줄 말은 날짜 칸이 갖는다 */
export function CalendarCompletionMarks({
  placedMarks,
  scale,
  selectedDateKey,
}: CalendarCompletionMarksProps) {
  const effectLevel = useEffectLevel();
  const restColor = useResolvedColor('text-outline');
  const grooveColor = useResolvedColor('text-overlay');
  const windingMark = useWindingMark({
    placedMarks,
    selectedDateKey,
    isEnabled: HAS_WINDING[effectLevel],
  });

  return (
    // 붙을 때 이미 받아 둔 표시는 바로 보이고, 나중에 받은 표시만 흐리게 나타난다
    <LayoutAnimationConfig skipEntering>
      {/* 할 일이 없는 쪽은 Canvas를 올리지 않는다 */}
      {placedMarks != null && 0 < placedMarks.length && (
        <Animated.View entering={APPEARING} pointerEvents="none" style={StyleSheet.absoluteFill}>
          <CalendarCompletionMarks.Canvas
            placedMarks={placedMarks}
            windingMark={windingMark}
            scale={scale}
            restColor={restColor}
            grooveColor={grooveColor}
          />
        </Animated.View>
      )}
    </LayoutAnimationConfig>
  );
}

interface UseWindingMarkOptions extends Pick<
  CalendarCompletionMarksProps,
  'placedMarks' | 'selectedDateKey'
> {
  isEnabled: boolean;
}

/** 감는 날의 표시. 다 감은 뒤에도 다른 날을 감을 때까지 그날로 남아, 날짜만 옮길 때 쪽 그림을 새로 만들지 않는다 */
function useWindingMark({
  placedMarks,
  selectedDateKey,
  isEnabled,
}: UseWindingMarkOptions): PlacedMark | undefined {
  const selectedMark = placedMarks?.find(
    (placed) => placed.dateKey === selectedDateKey && !placed.isFaded,
  );
  const current: ShownDay = {
    dateKey: selectedDateKey,
    markKey: selectedMark?.mark.key,
    isLoaded: placedMarks != null,
  };
  const [previous, setPrevious] = useState(current);
  const [windingDateKey, setWindingDateKey] = useState<DateKey | null>(null);

  // effect에서 알면 다 감긴 새 모양이 한 프레임 먼저 보여, 바뀐 그 렌더에서 바로 정한다
  if (!isEqual(previous, current)) {
    setPrevious(current);
    if (isEnabled && shouldWind(previous, current)) {
      setWindingDateKey(selectedDateKey);
    }
  }

  return placedMarks?.find((placed) => placed.dateKey === windingDateKey);
}

interface CalendarCompletionMarksCanvasProps extends CompletionMarkLook {
  placedMarks: readonly PlacedMark[];
  /** 쪽 그림에서 빼 따로 감는 날 */
  windingMark: PlacedMark | undefined;
}

/** 쪽마다 하나인 Canvas. 하루가 바뀌면 그날 그림과 쪽 그림 하나씩만 새로 만든다 */
function CalendarCompletionMarksCanvas({
  placedMarks,
  windingMark,
  ...look
}: CalendarCompletionMarksCanvasProps) {
  const pictures = useCompletionMarkPictures(look);
  const windingDateKey = windingMark?.dateKey;
  // 네이티브 그림은 가비지 컬렉션을 기다리지 않고 놓아야 해서 수명을 손으로 잡는다
  const page = useMemo(
    () =>
      recordPlacedMarks(
        placedMarks.filter((placed) => placed.dateKey !== windingDateKey),
        pictures,
      ),
    [placedMarks, pictures, windingDateKey],
  );
  useEffect(() => () => page.dispose(), [page]);
  useEffect(() => {
    pictures.retain(placedMarks.map((placed) => placed.mark));
  }, [pictures, placedMarks]);

  return (
    <Canvas style={StyleSheet.absoluteFill}>
      <Picture picture={page} />
      {windingMark != null && (
        <WindingMark
          key={windingMark.dateKey}
          placedMark={windingMark}
          picture={pictures.get(windingMark.mark)}
        />
      )}
    </Canvas>
  );
}
CalendarCompletionMarks.Canvas = CalendarCompletionMarksCanvas;

function useCompletionMarkPictures({ scale, restColor, grooveColor }: CompletionMarkLook) {
  // 크기나 테마가 바뀌면 그림을 모두 새로 그린다. 네이티브 그림을 품어 수명을 손으로 잡는다
  const pictures = useMemo(
    () => new CompletionMarkPictures({ scale, restColor, grooveColor }),
    [scale, restColor, grooveColor],
  );
  useEffect(() => () => pictures.dispose(), [pictures]);

  return pictures;
}

interface WindingMarkProps {
  placedMark: PlacedMark;
  picture: SkPicture;
}

/** 표시가 바뀔 때마다 작게 말려 있다가 제 크기로 감긴다 */
function WindingMark({ placedMark: { x, y, mark }, picture }: WindingMarkProps) {
  const progress = useSharedValue(0);
  const startRadians = toRadians(ROLL_START_DEGREES[mark.status]);
  const transform = useDerivedValue(() => [
    { rotate: mix(progress.get(), startRadians, 0) },
    { scale: mix(progress.get(), WINDING_START_SCALE, 1) },
  ]);

  useEffect(() => {
    scheduleOnUI(() => {
      'worklet';
      // 감기는 중에 또 바뀌면 처음으로 돌아가지 않고 마지막 모양까지 이어 감는다
      if (progress.get() === 1) {
        progress.set(0);
      }
      progress.set(withTiming(1, WINDING_TIMING));
    });
    return () => cancelAnimation(progress);
  }, [mark.key, progress]);

  return (
    <Group transform={[{ translateX: x }, { translateY: y }]}>
      <Group transform={transform}>
        <Picture picture={picture} />
      </Group>
    </Group>
  );
}
