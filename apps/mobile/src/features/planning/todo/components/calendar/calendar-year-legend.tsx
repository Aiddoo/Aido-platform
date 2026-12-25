import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import { HStack, Text } from '@src/shared/ui';
import type { ReactNode } from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

import { useCompleteDayPaper } from '../../hooks/use-complete-day-paper';
import { GROOVE_TILT_DEGREES } from '../../utils/calendar-completion-mark.geometry';
import { getYearDayShapes } from '../../utils/calendar-year.geometry';

const LEGEND_CELL_WIDTH = 17;

interface CalendarYearLegendProps {
  /** 이 해에 보이는 색 하나. 표시가 없는 해는 없다 */
  color: string | undefined;
}

/** 표시를 읽는 법. 날짜마다 정확한 수는 월 보기의 칸이 읽어 준다 */
export function CalendarYearLegend({ color }: CalendarYearLegendProps) {
  const { t } = useTranslation('todo');
  const accentColor = useResolvedColor('text-accent');
  const [paperColor, paperRatio] = useCompleteDayPaper();
  const shapes = getYearDayShapes(LEGEND_CELL_WIDTH);
  const markColor = color ?? accentColor;

  return (
    <HStack
      justify="center"
      gap={16}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <LegendItem name={t('calendar.legend.completeDay')}>
        <Circle r={shapes.circleRadius} fill={markColor} fillOpacity={1 - paperRatio} />
        {shapes.grooves.map(({ start, control, end }) => (
          <Path
            key={start.y}
            d={`M${start.x} ${start.y}Q${control.x} ${control.y} ${end.x} ${end.y}`}
            stroke={paperColor}
            strokeWidth={shapes.grooveWidth}
            strokeLinecap="round"
            fill="none"
            transform={`rotate(${GROOVE_TILT_DEGREES})`}
          />
        ))}
      </LegendItem>
      <LegendItem name={t('calendar.legend.remainingDay')}>
        <Path
          d={`M${shapes.wave.map(({ x, y }) => `${x} ${y - LEGEND_CELL_WIDTH / 2}`).join('L')}`}
          stroke={markColor}
          strokeWidth={shapes.waveWidth}
          strokeLinecap="round"
          fill="none"
        />
      </LegendItem>
    </HStack>
  );
}

function LegendItem({ name, children }: { name: string; children: ReactNode }) {
  const halfWidth = LEGEND_CELL_WIDTH / 2;

  return (
    <HStack gap={6} align="center">
      <Svg
        width={LEGEND_CELL_WIDTH}
        height={LEGEND_CELL_WIDTH}
        viewBox={`${-halfWidth} ${-halfWidth} ${LEGEND_CELL_WIDTH} ${LEGEND_CELL_WIDTH}`}
      >
        {children}
      </Svg>
      <Text size="e1" weight="semibold" color="muted">
        {name}
      </Text>
    </HStack>
  );
}
