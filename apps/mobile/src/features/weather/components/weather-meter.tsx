import { Box } from '@src/shared/ui';

import { useWeatherSurface } from '../hooks/use-weather-surface';

const METER_HEIGHT = 5;
const DOT_SIZE = 10;
const RING_WIDTH = 2.5;
const RING_SIZE = DOT_SIZE + RING_WIDTH * 2;

interface WeatherMeterProps {
  /** 왼쪽부터 같은 간격으로 놓을 그라데이션 색 */
  colors: readonly string[];
  /** 0~1 사이 현재 값 자리. 값이 없으면 점을 그리지 않는다. */
  position: number | null;
}

/** 등급 그라데이션 막대 위에 지금 값을 흰 점으로 찍는다. 점 테두리는 카드 색조를 따른다. */
export function WeatherMeter({ colors, position }: WeatherMeterProps) {
  const { nowRing } = useWeatherSurface();

  return (
    <Box
      className="relative rounded-full"
      style={{
        height: METER_HEIGHT,
        backgroundImage: `linear-gradient(to right, ${colors.join(', ')})`,
      }}
      accessible={false}
    >
      {position != null && (
        <Box
          className="absolute items-center justify-center rounded-full"
          style={{
            left: `${position * 100}%`,
            top: (METER_HEIGHT - RING_SIZE) / 2,
            width: RING_SIZE,
            height: RING_SIZE,
            marginLeft: -RING_SIZE / 2,
            backgroundColor: nowRing,
          }}
        >
          <Box className="rounded-full bg-on-sky" style={{ width: DOT_SIZE, height: DOT_SIZE }} />
        </Box>
      )}
    </Box>
  );
}
