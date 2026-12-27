import type { Instant } from '@src/shared/date/instant';
import { useIsAnimationActive } from '@src/shared/hooks/use-is-animation-active';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { Box } from '@src/shared/ui';
import { useId } from 'react';
import Animated, { css } from 'react-native-reanimated';
import Svg, { Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import { SUN_COLORS } from '../../constants/weather-colors.constants';
import type { ForecastDay } from '../../domains/forecast-day.model';
import {
  findSunArcPosition,
  isSunBelowHorizon,
  SUN_ARC_HORIZON_Y,
  SUN_ARC_PATHS,
  SUN_ARC_VIEWBOX,
} from '../../utils/sun-arc.geometry';

const SUN_DOT_SIZE = 14;
const NIGHT_SUN_DOT_SIZE = 10;
const SUN_DOT_RING = 2;
const NIGHT_SUN_OPACITY = 0.45;
const PULSE_DURATION_MS = 2600;
const PULSE_MAX_SCALE = 2.6;
const PULSE_START_OPACITY = 0.7;

const SUN_PULSE = css.keyframes({
  from: { opacity: PULSE_START_OPACITY, transform: [{ scale: 1 }] },
  to: { opacity: 0, transform: [{ scale: PULSE_MAX_SCALE }] },
});

const SUN_PULSE_STYLE = {
  animationName: SUN_PULSE,
  animationDuration: PULSE_DURATION_MS,
  animationTimingFunction: 'ease-out',
  animationIterationCount: 'infinite',
} as const;

interface WeatherSunArcProps {
  /** 오늘의 일출·일몰. 하나라도 없으면 해를 그리지 않는다 */
  day: Pick<ForecastDay, 'sunrise' | 'sunset'>;
  now: Instant;
}

/** viewBox를 부모 폭에 맞춰 늘리고, 해 점은 늘어나도 둥글도록 퍼센트 자리에 따로 올린다. */
export function WeatherSunArc({ day, now }: WeatherSunArcProps) {
  const position = findSunArcPosition(day, now);
  // 해가 지평선 아래면 점을 작고 흐리게 그리고 빛 퍼짐을 끈다
  const isNight = isSunBelowHorizon(day, now);
  const dayGradientId = useId();
  const dotSize = isNight ? NIGHT_SUN_DOT_SIZE : SUN_DOT_SIZE;
  const dayColor = useResolvedColor('text-foreground/70');
  const nightColor = useResolvedColor('text-foreground/20');
  const horizonColor = useResolvedColor('text-foreground/16');

  return (
    <Box className="relative" style={{ height: SUN_ARC_VIEWBOX.height }}>
      <Svg
        width="100%"
        height={SUN_ARC_VIEWBOX.height}
        viewBox={`0 0 ${SUN_ARC_VIEWBOX.width} ${SUN_ARC_VIEWBOX.height}`}
        preserveAspectRatio="none"
        accessible={false}
      >
        <Defs>
          <LinearGradient id={dayGradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={SUN_COLORS.glow} stopOpacity={0.35} />
            <Stop offset="1" stopColor={SUN_COLORS.glow} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d={SUN_ARC_PATHS.dayFill} fill={`url(#${dayGradientId})`} />
        <Path
          d={SUN_ARC_PATHS.nightBefore}
          fill="none"
          stroke={nightColor}
          strokeWidth={2}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        <Path
          d={SUN_ARC_PATHS.day}
          fill="none"
          stroke={dayColor}
          strokeWidth={2}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        <Path
          d={SUN_ARC_PATHS.nightAfter}
          fill="none"
          stroke={nightColor}
          strokeWidth={2}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        <Line
          x1={0}
          x2={SUN_ARC_VIEWBOX.width}
          y1={SUN_ARC_HORIZON_Y}
          y2={SUN_ARC_HORIZON_Y}
          stroke={horizonColor}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      </Svg>
      {position != null && (
        <Box
          className="absolute"
          style={{
            left: `${(position.x / SUN_ARC_VIEWBOX.width) * 100}%`,
            top: position.y,
            width: dotSize,
            height: dotSize,
            marginLeft: -dotSize / 2,
            marginTop: -dotSize / 2,
            opacity: isNight ? NIGHT_SUN_OPACITY : 1,
          }}
        >
          {!isNight && <SunPulse />}
          <Box
            className="absolute inset-0 rounded-full bg-on-sky"
            style={{ borderWidth: SUN_DOT_RING, borderColor: SUN_COLORS.yellow }}
          />
        </Box>
      )}
    </Box>
  );
}

/** 시안 wxPulse: 해 점에서 퍼지는 빛. 동작 줄이기·화면 밖·앱 비활성에서는 멈춘다. */
function SunPulse() {
  const isAnimating = useIsAnimationActive();

  return (
    <Animated.View
      pointerEvents="none"
      className="absolute inset-0 rounded-full"
      style={[{ backgroundColor: SUN_COLORS.glow }, isAnimating ? SUN_PULSE_STYLE : { opacity: 0 }]}
    />
  );
}
