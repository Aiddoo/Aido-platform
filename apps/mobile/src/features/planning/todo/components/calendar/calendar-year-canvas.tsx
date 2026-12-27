import { ANIMATION } from '@src/shared/constants/animation';
import type { YearMonth } from '@src/shared/date/calendar-year';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Canvas, Group, Paint, Picture } from 'react-native-skia';

import { useCompleteDayPaper } from '../../hooks/use-complete-day-paper';
import type { CalendarYearLayout } from '../../utils/calendar-year.geometry';
import type { YearDayMark } from '../../utils/calendar-year.view-model';
import { recordYearMarks, recordYearNumbers } from './calendar-year-pictures';

const UPCOMING_NUMBER_OPACITY = 0.55;
const APPEAR_TIMING = {
  duration: ANIMATION.durationMs.normal,
  easing: Easing.out(Easing.cubic),
  reduceMotion: ReduceMotion.System,
};

interface CalendarYearCanvasProps {
  layout: CalendarYearLayout;
  months: readonly YearMonth[];
  /** 아직 받지 못했으면 없다 */
  marks: readonly YearDayMark[] | undefined;
}

/** 열두 달의 숫자와 표시를 Canvas 하나에 그린다. 숫자는 기록과 상관없어 하루를 체크해도 다시 그리지 않는다 */
export function CalendarYearCanvas({ layout, months, marks }: CalendarYearCanvasProps) {
  const todayColor = useResolvedColor('text-accent');
  const onTodayColor = useResolvedColor('text-accent-foreground');
  const pastColor = useResolvedColor('text-foreground');
  const upcomingColor = useResolvedColor('text-muted');
  const [paperColor, paperRatio] = useCompleteDayPaper();
  const appearOpacity = useAppearOpacity(marks != null);
  // 네이티브 그림은 가비지 컬렉션을 기다리지 않고 놓아야 해서 수명을 손으로 잡는다
  const numbersPicture = useMemo(
    () =>
      recordYearNumbers({
        layout,
        months,
        todayColor,
        numberStyles: {
          past: { color: pastColor, opacity: 1 },
          current: { color: onTodayColor, opacity: 1 },
          upcoming: { color: upcomingColor, opacity: UPCOMING_NUMBER_OPACITY },
        },
      }),
    [layout, months, todayColor, pastColor, onTodayColor, upcomingColor],
  );
  useEffect(() => () => numbersPicture.dispose(), [numbersPicture]);
  const marksPicture = useMemo(
    () => (marks == null ? null : recordYearMarks({ layout, marks, paperColor, paperRatio })),
    [layout, marks, paperColor, paperRatio],
  );
  useEffect(() => () => marksPicture?.dispose(), [marksPicture]);

  return (
    <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
      {marksPicture != null && (
        // Picture에는 Group의 opacity가 닿지 않아 한 겹으로 흐리게 한다
        <Group layer={<Paint opacity={appearOpacity} />}>
          <Picture picture={marksPicture} />
        </Group>
      )}
      <Picture picture={numbersPicture} />
    </Canvas>
  );
}

/** 늦게 받은 표시만 흐리게 띄운다. 숫자와 한 Canvas라 View의 `entering`을 쓸 수 없다 */
function useAppearOpacity(isLoaded: boolean) {
  const opacity = useSharedValue(isLoaded ? 1 : 0);

  useEffect(() => {
    opacity.set(withTiming(isLoaded ? 1 : 0, APPEAR_TIMING));
    return () => cancelAnimation(opacity);
  }, [isLoaded, opacity]);

  return opacity;
}
