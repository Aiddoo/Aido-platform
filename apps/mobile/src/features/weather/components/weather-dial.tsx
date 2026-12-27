import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';

import {
  DIAL_CENTER,
  DIAL_VIEWBOX_SIZE,
  type DialTicks,
  PRESSURE_GAUGE_LABELS,
  toCompassDial,
  toPressureGauge,
} from '../utils/weather-dial.geometry';
import { getCompassShortLabelKey } from '../utils/weather-labels.view-model';

const DIAL_FONT = { regular: 'WantedSans-Medium', label: 'WantedSans-SemiBold' } as const;
const DIAL_VIEWBOX = `0 0 ${DIAL_VIEWBOX_SIZE} ${DIAL_VIEWBOX_SIZE}`;
/** 가운데 값은 중심보다 조금 위, 단위는 조금 아래에 둔다. */
const VALUE_OFFSET_Y = -4;
const UNIT_OFFSET_Y = 14;

function DialTicksPaths({ minorTicks, majorTicks }: DialTicks) {
  const minorColor = useResolvedColor('text-foreground/24');
  const majorColor = useResolvedColor('text-foreground/70');
  return (
    <>
      <Path
        d={minorTicks}
        stroke={minorColor}
        strokeWidth={1.2}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d={majorTicks}
        stroke={majorColor}
        strokeWidth={1.6}
        strokeLinecap="round"
        fill="none"
      />
    </>
  );
}

function DialLabel({ x, y, children }: { x: number; y: number; children: string }) {
  const color = useResolvedColor('text-muted');
  return (
    <SvgText
      x={x}
      y={y}
      textAnchor="middle"
      alignmentBaseline="central"
      fill={color}
      fontFamily={DIAL_FONT.label}
      fontSize={10}
    >
      {children}
    </SvgText>
  );
}

function DialCenter({ value, unit }: { value: string; unit: string }) {
  const valueColor = useResolvedColor('text-foreground');
  const unitColor = useResolvedColor('text-muted');
  return (
    <>
      <SvgText
        x={DIAL_CENTER}
        y={DIAL_CENTER + VALUE_OFFSET_Y}
        textAnchor="middle"
        alignmentBaseline="central"
        fill={valueColor}
        fontFamily={DIAL_FONT.regular}
        fontSize={22}
        letterSpacing={-0.6}
      >
        {value}
      </SvgText>
      <SvgText
        x={DIAL_CENTER}
        y={DIAL_CENTER + UNIT_OFFSET_Y}
        textAnchor="middle"
        alignmentBaseline="central"
        fill={unitColor}
        fontFamily={DIAL_FONT.label}
        fontSize={10}
      >
        {unit}
      </SvgText>
    </>
  );
}

interface WeatherCompassProps {
  size: number;
  /** 바람이 불어오는 방위(도). 바람이 없으면 null이라 바늘을 그리지 않는다 */
  direction: number | null;
  value: string;
  unit: string;
}

/** 풍향 나침반. 꼬리는 바람이 불어오는 쪽, 화살촉은 불어 가는 쪽이다. */
export function WeatherCompass({ size, direction, value, unit }: WeatherCompassProps) {
  const { t } = useTranslation('weather');
  const dial = toCompassDial(direction);
  const needleColor = useResolvedColor('text-accent');

  return (
    <Svg width={size} height={size} viewBox={DIAL_VIEWBOX} accessible={false}>
      <DialTicksPaths {...dial} />
      {dial.cardinals.map(({ direction: cardinal, position }) => (
        <DialLabel key={cardinal} x={position.x} y={position.y}>
          {t(getCompassShortLabelKey(cardinal))}
        </DialLabel>
      ))}
      {dial.needle != null && (
        <>
          <Path
            d={dial.needle.stroke}
            stroke={needleColor}
            strokeWidth={2.4}
            strokeLinecap="round"
            fill="none"
          />
          <Path d={dial.needle.head} fill={needleColor} />
          <Circle cx={dial.needle.tail.x} cy={dial.needle.tail.y} r={3.2} fill={needleColor} />
        </>
      )}
      <DialCenter value={value} unit={unit} />
    </Svg>
  );
}

interface WeatherPressureGaugeProps {
  size: number;
  /** 해면 기압(hPa) */
  pressure: number;
}

export function WeatherPressureGauge({ size, pressure }: WeatherPressureGaugeProps) {
  const { t } = useTranslation('weather');
  const gauge = toPressureGauge(pressure);
  const needleColor = useResolvedColor('text-accent');

  return (
    <Svg width={size} height={size} viewBox={DIAL_VIEWBOX} accessible={false}>
      <DialTicksPaths {...gauge} />
      <DialLabel {...PRESSURE_GAUGE_LABELS.low}>{t('details.pressureLow')}</DialLabel>
      <DialLabel {...PRESSURE_GAUGE_LABELS.high}>{t('details.pressureHigh')}</DialLabel>
      <Path
        d={gauge.needle}
        stroke={needleColor}
        strokeWidth={2.4}
        strokeLinecap="round"
        fill="none"
      />
      <Path d={gauge.head} fill={needleColor} />
      <DialCenter value={String(Math.round(pressure))} unit={t('details.pressureUnit')} />
    </Svg>
  );
}
